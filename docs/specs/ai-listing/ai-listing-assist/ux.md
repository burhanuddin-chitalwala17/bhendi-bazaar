# UX — ai-listing/ai-listing-assist

- **Status:** Signed off
- **Verified:** 2026-12-23
- **Prototype:** the programme's, signed off (programme Q43): https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN ·
  source [../prototype/](../prototype/). Screens this part uses: **3 · Photos and a few words**
  (`Photos.dc.html`: the notes box, "Write it for me" and the provider line, here inside the form's
  "What it is" step), **4 · Writing the suggestion** (`Writing.dc.html`), **5 · Suggestion and first
  questions** (`Suggestion.dc.html`, its top half: the fields written), **10 · Switched to the form**
  (`Form.dc.html`: "Written for you" marks), **12 · Suggestion couldn't be written**
  (`AiFailed.dc.html`), **13 · Limit reached, suggestions paused** (`Paused.dc.html`),
  **23 · Suggestion came back partly** (`PartialSuggestion.dc.html`). No new screen was drawn.
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [../decisions.md](../decisions.md),
  [../hld.md](../hld.md) D4–D7, D9, D10, [../listing-drafts/ux.md](../listing-drafts/ux.md),
  today's `src/components/shared/forms/product/`, `src/components/subscriptions/` and
  `src/components/product/improve-dialog.tsx`

> Phone first (~360px). This part lives in the **form**: the chat's versions of the same moments are
> listing-chat's ux.md, which reuses these words. A suggestion is help, never a gate: the seller can
> ignore it, type over it, or never ask. Words: **suggestion**, **draft**, **Put on sale**,
> **Bhendi-Bazaar.Com** (programme Q34). The button keeps its normal look in every state, even
> where prototype screen 13 drew it grey: tapping it explains (R1).
> Screens are numbered W1–W8 so they don't collide with the spec's acceptance ids A1–A17.

## Screens
| # | Screen | Route | Where | Serves | Prototype |
|---|---|---|---|---|---|
| W1 | "Write it for me" panel | `/org/[orgId]/products/new` (from listing-chat, `…/new?view=form`), `/org/[orgId]/products/[id]/edit` (and the admin's same form) | Top of the **What it is** step; on a product on sale, the edit overview's "What it is" section | R1, R10, R11, R14, R15 | 3, 13 |
| W2 | Writing | Same | The panel, in place | R9 | 4 |
| W3 | Suggested fields | Same | The What it is step's own fields, marked; an offer under a field already filled | R2–R6, R8, R9 | 5, 10, 23 |
| W4 | "Buyers will want to know" | Same | Under the panel | R7 | 5, 12 |
| W5 | Review's "Written for you" list | Same, Review step | Review | R6 | 10 |
| W6 | Admin: the shop's plan | `/admin/orgs/[orgId]`, Plan tab | Today's feature switches | R13 | — (today's `admin-org-plan`) |
| W7 | Improve photos, paused | Wherever today's improve dialog opens (library, product form) | Today's usage line and run | R17 | — (today's dialog) |
| W8 | Privacy notice | The policies page, privacy section (`ROUTES` policies, `privacy`) | Footer → Privacy | R15 | — (today's page) |

**No UI, by design:** R3 and R4 (what a suggestion may say and never fills) show only as their
absence, tested by A1, A2 and A7; R12, R16 and A14 (cost, outcome and kept/edited/cleared counts)
are read in the saved query only.

## Journeys
1. **A new draft, written for them (A3, A4, A8).** Photos (2 added) → Next → What it is: the panel
   says "Tell us about it, in a few words — or leave it empty", the notes box, **Write it for me**
   and "Your photos and words are sent to our AI provider to write a suggestion." → types "cotton
   kurta, hand block print, sizes M L XL" → **Write it for me** → the panel shows "Writing your
   listing…" → the seller types a name meanwhile → the reply arrives in 6 seconds → description,
   key features and category fill and each shows "Written for you"; the name they typed stays,
   with "Suggested: Blue Cotton Hand Block Print Kurta · Use this" under it → under the panel,
   "Buyers will want to know: Sleeve length · Fit · Wash care", each opening Details at its field.
2. **Check and put on sale (A4).** Changes one word of the description → its mark goes → Review
   lists "Written for you, not checked yet: Key features, Category", each opening its field →
   **Put on sale** works with them still marked (listing-drafts S4).
3. **A product on sale (A5).** Products → a kurta on sale → Edit → What it is → **Write it for me**
   → empty fields fill in the form only, marked, with "Buyers see this only after you tap Save
   changes." → **Save changes** → saved, marks gone. Leaving without saving: today's "Leave without
   saving?".
4. **It goes wrong (A6, A12).** **Write it for me** → after 15 seconds: "We couldn't write this
   just now. Fill it in yourself, or try again in a moment. Nothing you typed has changed." →
   **Try again** / **Fill it in myself** (closes the message, focuses Name). A refused photo: "We
   couldn't use this photo. Try another — the product on its own, in good light." → **Replace
   photo** opens Photos. W4 shows its questions either way.
5. **Only part came back (programme Q45).** The reply holds no usable category → name, description
   and key features fill; Category reads "We couldn't tell the category. Pick one." with the picker
   opened → once picked, W4 shows that type's questions.
6. **Limits and pauses (A10, A11, A13).** No photo yet → tap → "Add a photo first — we write from
   your photos." with **Add photos**. A photo still uploading → "Waiting for your photo to upload…"
   then writing starts by itself. Three left today → the line reads "3 of today's 50 left." Daily
   limit → tap on a new product → "You've used today's 50. More from midnight." and the form
   carries on; on a product already written today, **Write it again** still works (Q32).
7. **The admin switches it off for a shop (A15).** Admin → shop → Plan → **AI listing** → Turn off
   → the shop's next tap reads "Write it for me isn't available right now."

## State matrix — W1 "Write it for me" panel
| State | What the person sees | Action |
|---|---|---|
| First use | Title "Write it for me"; "Tell us about it, in a few words — or leave it empty."; notes box (placeholder "e.g. cotton kurta, hand block print, sizes M L XL", hint "Any language: English, Hindi, Gujarati, Urdu or Hinglish."); **Write it for me**; provider line | Write it for me |
| Empty | No photo: tap → "Add a photo first — we write from your photos." with **Add photos** (opens Photos). Every photo failed to upload: tap → "Your photos haven't uploaded yet — check them on Photos." with **Go to Photos**. Notes empty is fine: it writes from photos alone | Add photos / Go to Photos |
| Loading | A photo uploading: tap → "Waiting for your photo to upload…", then W2 starts by itself | — |
| Partial | Some photos failed to upload: it writes from the ones that did, and W2 says "Written from {n} of your photos." | — |
| Success | Moves to W2; after it, the panel collapses to one line "Written for you · Write it again". After the third ask on this product, the line under the button reads "Asking again here counts as another product." before the fourth tap (Q21) | Write it again |
| Retryable error | Offline when tapping: "You're offline. Write it for me needs a connection — try again when you're back." Nothing is counted | Close |
| Terminal error | AI listing off for this shop or everyone: tap → "Write it for me isn't available right now." and "You can fill it in yourself — everything else works." | Close |
| Refused | Limits on a new product (R10, R11; Q32): "You've used today's 50. More from midnight." · "You've used this month's suggestions. More from 1 {month}." (the 150 products or the shop's ₹750) · "Write it for me is paused until 1 {month}." (listing's limit or the ceiling over all AI). Each followed by "You can fill it in yourself — everything else works." | Close |
| Stale | The count line is read when the step opens and again on tap; a tap that finds a limit reached meanwhile shows the Refused message | — |
| Long content | Notes box grows to 5 lines then scrolls; limit 2,000 characters, counter from 1,800 ("{n}/2000") (Q22) | — |
| Many items | Up to 10 photos (today's cap), all sent at medium resolution (programme Q32); the seller sees no difference | — |
| Slow | n/a here — the tap answers at once; waiting is W2 | — |
| Phone / tablet / desktop | Phone: full width at the top of the step. `md:` the same, in the step pane. `lg:` the same; the buyer preview beside the form updates when fields fill | — |

The count line shows only at five or fewer left of whichever limit is closer: "{n} of today's 50
left." or "{n} of this month's 150 left." (R10; Q23). The prototype's "I'll write it myself" is not
a button here: in the form the fields are already in front of the seller, so not tapping is
writing it themselves; the chat keeps it (listing-chat).

## State matrix — W2 Writing
| State | What the person sees | Action |
|---|---|---|
| First use | n/a — W2 is the same every time | — |
| Empty | n/a — W2 starts only with a photo (W1 Empty) | — |
| Loading | In the panel: "Writing your listing…" with a progress bar, "Looking at your {n} photos and your words." and "Usually under 10 seconds. You can keep typing or move to another step — nothing you type is replaced." (Q24) | Keep working |
| Partial | Some fields came back: see W3 Partial | — |
| Success | Panel collapses; W3 and W4 show; on another step a toast: "Your suggestion is in — see What it is" | See What it is |
| Retryable error | Service slow, down, or a reply that made no sense: "We couldn't write this just now. Fill it in yourself, or try again in a moment. Nothing you typed has changed." The server stops waiting before 15 seconds and nothing arriving later is ever applied (Q29). On another step, a toast: "We couldn't write this just now — fill it in yourself." | **Try again** · Fill it in myself |
| Terminal error | A photo refused: "We couldn't use this photo. Try another — the product on its own, in good light." (the photo is named only if the reply identifies it) | **Replace photo** |
| Refused | n/a once writing has started — the limits are checked and the call reserved before it starts (hld.md D6). The feature switched off during the wait: the call already made finishes and applies (Q33) | — |
| Stale | During the wait: the seller left the form → nothing is applied (hld.md D7), and on return the panel is as before. The seller put the draft on sale → nothing is applied to the product; the reply is offered under its fields as on a product on sale (Q30). The seller removed a photo it read → the reply is not used: "You removed a photo while we were writing, so we didn't use this. Write it again?" (Q34). The draft was removed on another device → listing-drafts S2's "This draft was removed on another device." | Write it again |
| Long content | n/a — the panel shows one status line, whatever the reply's length | — |
| Many items | n/a — one product, one call | — |
| Slow | Past 10 s: "Taking a little longer…"; at 15 s: the Retryable error | — |
| Phone / tablet / desktop | The same panel at every size | — |

An abandoned or timed-out ask counts as one of the product's three, and against the shop's
limits, because it may have been billed (hld.md D4; Q29).

## State matrix — W3 Suggested fields
| State | What the person sees | Action |
|---|---|---|
| First use | Empty fields filled: Name, Description, Key features (up to five), Category; each label shows "Written for you" | Change any |
| Empty | Every field of the reply was dropped (failed our checks): "We couldn't use what came back. Fill it in yourself, or try again." | Try again |
| Loading | n/a — fields fill at once when the reply arrives | — |
| Partial | The fields that passed fill; a missing category reads "We couldn't tell the category. Pick one." with the picker opened (programme Q45); other missing fields stay empty with no message | Pick a category |
| Success | Typing in a marked field removes its mark; "Use this" swaps a suggestion in and marks it | — |
| Retryable error | n/a — applying is the server's, inside W2 | — |
| Terminal error | n/a — nothing on screen can fail once applied; a later save problem is listing-drafts S2's | — |
| Refused | A field the seller filled before the ask, or touched during the wait (even if not yet saved), is never replaced: under it "Suggested: {text}" with **Use this** · Keep mine (Q8, Q31). Use this on Category goes through today's category-change sheet; on Key features it replaces the whole list | Use this / Keep mine |
| Stale | Another device changed the draft during the wait: the reply fills only fields still empty on the server; this device then shows listing-drafts S2's conflict notice | Carry on |
| Long content | A suggested description longer than 6 lines shows 6 with "Show all"; the offer under a filled field shows 2 lines with "Show all" | Show all |
| Many items | Key features: at most five, as the field allows | — |
| Slow | n/a — applied in one step | — |
| Phone / tablet / desktop | Marks are a small label beside the field's label at every size; the `lg:` buyer preview shows suggested text unmarked, as buyers would | — |

On a product on sale, a line under the panel: "Buyers see this only after you tap Save changes."
If a phone number, email, UPI id, handle or link was left out: "We left out contact details —
buyers reach you through Bhendi-Bazaar.Com." (Q25)

## State matrix — W4 "Buyers will want to know"
| State | What the person sees | Action |
|---|---|---|
| First use | After the first suggestion, or when none can be made or suggestions are paused: "Buyers will want to know" and up to three questions, each "{question} · {step}", in readiness order | Tap a question |
| Empty | None left: the section does not show (R7) | — |
| Loading | n/a — computed with the step (hld.md D9) | — |
| Partial | No category yet: the minimum's open items (hld.md D9), e.g. "Category · What it is", "Packed weight · Price & stock", and "Pick a category to see what buyers ask about it." | — |
| Success | Answering one (in its step) removes it and the next one moves up | — |
| Retryable error | n/a — no AI call; shown even when writing failed or is paused (R7) | — |
| Terminal error / Refused | n/a — questions are advice and can't fail or be refused (ADR-0053) | — |
| Stale | Re-ranked when the seller returns to What it is | — |
| Long content | A question label wraps to two lines | — |
| Many items | At most three, then "+{n} more on Review" | Review |
| Slow | n/a — computed inline | — |
| Phone / tablet / desktop | A short list under the panel at every size | — |

## State matrix — W5 Review's "Written for you" list
| State | What the person sees | Action |
|---|---|---|
| First use / Success | "Written for you, not checked yet" and the marked fields, each opening its field; "Put on sale counts as checking them." | Open a field |
| Empty | No marked fields: the section does not show | — |
| Loading / Partial / Retryable / Terminal / Refused / Slow | n/a — read from the draft already on screen; marks never stop Put on sale (Q7) | — |
| Stale | Re-read on entering Review | — |
| Long content | Field names only | — |
| Many items | At most four fields can be marked | — |
| Phone / tablet / desktop | As today's Review lines | — |

## State matrix — W6 Admin plan switch
| State | What the person sees | Action |
|---|---|---|
| First use / Success | A fourth row in today's Plan tab: "AI listing" · "Write it for me, Add many products, suggestions in the product chat, voice and video. Free." · On (every shop, Q5, Q41) | Turn off |
| Empty | n/a — every shop has the row | — |
| Loading / Retryable / Refused / Stale | Today's switch states (`plan-switch-row`), unchanged | — |
| Partial | n/a — one switch, on or off | — |
| Terminal error | n/a — the switch takes any value | — |
| Long content / Many items / Slow | n/a — one row | — |
| Phone / tablet / desktop | As today's Plan tab | — |

Turning it off asks today's confirmation with: "Write it for me, bulk sorting, suggestions in the
product chat, voice and video stop for this shop. Questions, the form, the chat's question cards
and drafts keep working." Today's tab lead "What this shop pays for." becomes "What this shop can
use. Changes apply on the shop's next screen." since AI listing is free.

## State matrix — W7 Improve photos, paused
| State | What the person sees | Action |
|---|---|---|
| Refused | The platform's monthly image limit or the ceiling over all AI reached: today's usage line, before the tap, reads "Enhancement is paused until 1 {month}: the platform's monthly limit is reached." and a run refused for it says the same (replacing "…Try again tomorrow." for these two limits; the daily cap keeps today's words) | Close |
| All other rows | Today's improve dialog states, unchanged (image-enhancement) | — |

## State matrix — W8 Privacy notice
A page of text: First use, Success and Long content are the paragraph below; every other row is
n/a — nothing loads, fails or is refused beyond today's page.

## Copy deck
**Panel**
- Title "Write it for me" · lead "Tell us about it, in a few words — or leave it empty."
- Notes placeholder "e.g. cotton kurta, hand block print, sizes M L XL" · hint "Any language: English, Hindi, Gujarati, Urdu or Hinglish." · counter "{n}/2000"
- Button **Write it for me** · after: "Written for you · Write it again"
- Provider line "Your photos and words are sent to our AI provider to write a suggestion."
- Count "{n} of today's 50 left." · "{n} of this month's 150 left." · "Asking again here counts as another product."
- No photo "Add a photo first — we write from your photos." · **Add photos** · "Your photos haven't uploaded yet — check them on Photos." · **Go to Photos**
- Uploading "Waiting for your photo to upload…"
- Offline "You're offline. Write it for me needs a connection — try again when you're back."
- Limits "You've used today's 50. More from midnight." · "You've used this month's suggestions. More from 1 {month}." · "Write it for me is paused until 1 {month}." · "Write it for me isn't available right now." · each followed by "You can fill it in yourself — everything else works." · **Close**

**Writing**
- "Writing your listing…" · "Looking at your {n} photos and your words." · "Written from {n} of your photos." · "Usually under 10 seconds. You can keep typing or move to another step — nothing you type is replaced." · "Taking a little longer…"
- Toasts "Your suggestion is in — see What it is" · "We couldn't write this just now — fill it in yourself."

**Failures**
- "We couldn't write this just now. Fill it in yourself, or try again in a moment. Nothing you typed has changed." · **Try again** · "Fill it in myself"
- "We couldn't use this photo. Try another — the product on its own, in good light." · **Replace photo**
- "We couldn't use what came back. Fill it in yourself, or try again."
- "You removed a photo while we were writing, so we didn't use this. Write it again?"

**Fields**
- Mark "Written for you" · "Suggested: {text}" · **Use this** · "Keep mine" · "Show all"
- "We couldn't tell the category. Pick one."
- On sale "Buyers see this only after you tap Save changes."
- Stripped "We left out contact details — buyers reach you through Bhendi-Bazaar.Com."

**Questions and Review**
- "Buyers will want to know" · "{question} · {step}" · "+{n} more on Review" · "Pick a category to see what buyers ask about it."
- "Written for you, not checked yet" · "Put on sale counts as checking them."

**Admin**
- Row "AI listing" · "Write it for me, Add many products, suggestions in the product chat, voice and video. Free."
- Off consequence "Write it for me, bulk sorting, suggestions in the product chat, voice and video stop for this shop. Questions, the form, the chat's question cards and drafts keep working."
- Tab lead "What this shop can use. Changes apply on the shop's next screen."

**Image enhancement**
- "Enhancement is paused until 1 {month}: the platform's monthly limit is reached."

**Privacy notice (wording changed by the owner's request, Q46, 2026-12-23; Q28 superseded)**
- "To write product suggestions for you, the photos and notes you add to a product are sent to our AI provider, Google (Gemini). The provider uses them only to write the suggestion and does not use them to train or improve its models. It keeps a copy for a limited time, only to detect misuse, and may handle it in other countries. You can always write a listing yourself instead."
  The no-training claim is true only while the production key belongs to a Cloud project with active
  billing (Google's terms read 2026-12-23; docs/INTEGRATIONS.md). "Does not show them to anyone else"
  was removed: Google logs prompts for a limited time and may handle them in other countries.
- The share-data list gains: "Google (Gemini), to write product suggestions from the photos, notes, recordings and videos a shop adds to a product."

## Decisions this UX raised
Logged in [decisions.md](decisions.md) as Q21–Q34.

## Sign-off
Signed off by owner, 2026-12-13 — all seven ai-listing parts together (next-steps.md, Stage 1).
