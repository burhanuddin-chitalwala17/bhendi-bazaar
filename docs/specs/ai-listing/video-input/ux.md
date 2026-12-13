# UX — ai-listing/video-input

- **Status:** Draft
- **Verified:** 2026-12-13
- **Prototype:** the programme's, signed off (programme Q43): https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN ·
  source [../prototype/](../prototype/). Screens this part uses: **3 · Photos and a few words** (its
  "Add a video instead · turn it round and talk"), **21 · A short video** (`Video.dc.html`), **22 ·
  What we found in your video** (`VideoRead.dc.html`). No new screen was drawn.
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [../decisions.md](../decisions.md),
  [../hld.md](../hld.md) D6, D7, D10, D12, D12a, [../ai-listing-assist/ux.md](../ai-listing-assist/ux.md)
  W1–W3 and W8, [../listing-chat/ux.md](../listing-chat/ux.md) C2, C3, C5,
  [../voice-input/ux.md](../voice-input/ux.md) V3, V4, [../listing-drafts/ux.md](../listing-drafts/ux.md)
  S1, product-video and today's `media-copy.ts`

> Phone first (~360px). A video is one more way to start the same suggestion: chosen where photos
> are chosen, read in the background (hld.md D12a: on the worker, at the half-price tier, usually a
> few minutes), then shown back as frames to tick and words to correct before the listing is written.
> Everything after "Write it for me" is ai-listing-assist's and listing-chat's. Private by default
> (Q2): the video is deleted once read unless the seller turns on "Also show this video to buyers".
> Nothing is greyed out (ADR-0053).
>
> No UI, by design: A7's first half — a private video is never listed in the media library or
> anywhere else; its store and deletion are the TRD's (hld.md D12).

## Screens
| # | Screen | Where | Reached by | Serves | Prototype |
|---|---|---|---|---|---|
| D1 | "Add a video instead" | A link under the photo slots: the chat's photo sheet (listing-chat C2) and the form's Write it for me panel (ai-listing-assist W1) (Q7) | Always there | R1, R8 | 3 |
| D2 | A short video | Full-screen sheet over the chat or form | Tap D1 | R1, R2, R7 | 21 |
| D3 | Uploading | A line under the photo slots, where D1 was | Use this video | R2 | 21 (its data line) |
| D4 | Watching your video | The same line; the draft's row in Drafts | Upload finished | R3, R9 | — (one line) |
| D5 | What we found | A message in the chat (C1); the panel in the form | Reading finished | R4–R7, R9 | 22 |
| D6 | Privacy notice | ai-listing-assist W8's paragraph, one sentence added | Footer → Privacy | R10 | — (today's page) |

## Journeys
1. **List from one video, in the chat (A2–A6).** New product chat → **Add photos** → photo sheet →
   **Add a video instead** → D2 "A short video": "Turn the product round slowly and say what it is —
   fabric, sizes, colours, care. Up to 90 seconds." → records 42 s → preview "0:42", Record again ·
   Pick another, "About 12 MB of data, after we make it smaller on your phone.", "Also show this
   video to buyers" off, "Your video is sent to our AI provider to write a suggestion. It counts as
   one of today's 50." → **Use this video** → "Uploading your video · 40%" → "Watching your video…
   You can carry on — we'll show what we found here." → seller types a note and goes on → D5 "What
   we found in your video": "We watched your video. Here's what we found — check it before we write
   your listing.", four frames, ticks two, "What we heard · correct any word" with the Hinglish
   words, corrects one, the numbers rows (voice-input V4) "Price, per piece · ₹150" **Yes** →
   **Write it for me** → listing-chat C3, the suggestion; exactly two photos added; "The video stays
   private and is deleted now that we've read it."
2. **From the form (Q7).** Product form, Photos and video → Write it for me panel → **Add a video
   instead** → the same D2–D5 inside the panel → **Write it for me** → W2/W3.
3. **Show it to buyers too (A7).** D2 → turn on "Also show this video to buyers" → "Buyers will see
   and hear this on the product page. Anything said or shown in it — your face, your home, a phone
   number — they'll see too." → Use this video → after it is read, it is in the product's gallery as
   today's product video ("Video is being prepared" until playable).
4. **Too long (A1).** Picks a 2-minute video → before any upload: "This video is 2:00. Videos can be
   up to 90 seconds — trim it in your phone's gallery, or record a shorter one." **Pick another** ·
   Record again.
5. **It goes wrong (A8).** A dark, silent video → D5 "We couldn't make much of this video — it was
   too dark and we heard nothing." with any frames found to tick, then **Add photos** · Type a note.
   Upload drops on a train → "Upload paused — no connection. It carries on when you're back online."
6. **Paused (A9).** Suggestions paused → tap **Add a video instead** → "Write it for me is paused
   until 1 {month}. Photos and typing still work." → adds photos.
7. **Leave and come back (Q9).** Uses a video → leaves for Products → Drafts shows the draft
   "Watching your video…" → later "Video read — check what we found" → opens → D5.

## State matrix — D1 "Add a video instead"
| State | What the person sees | Action |
|---|---|---|
| First use | Under the photo slots: "Add a video instead · turn it round and talk" | Add a video instead |
| Empty | n/a — always shown in the two places | — |
| Loading | n/a — a link | — |
| Partial | Photos already added: the same link; frames from the video join them (Q11) | Add a video instead |
| Success | → D2 | — |
| Retryable error | n/a — opening D2 makes no request | — |
| Terminal error | A browser that can't record or pick video: "This browser can't add a video here. Add photos instead." | Close |
| Refused | The box can't have a suggestion now: ai-listing-assist W1's words ("You've used today's 50. More from midnight." · "You've used this month's suggestions. More from 1 {month}." · "Write it for me is paused until 1 {month}." · "Write it for me isn't available right now."), then "Photos and typing still work." A video already being read for this product: "Your video is still being read." | Close |
| Stale | Limits read when the panel opens and again on tap | — |
| Long content | n/a — fixed words | — |
| Many items | n/a — one link | — |
| Slow | n/a | — |
| Phone / tablet / desktop | A text link at every size; on a computer "Add a video instead" picks a file (no recording) | — |

## State matrix — D2 A short video
| State | What the person sees | Action |
|---|---|---|
| First use | Title "A short video" · "Turn the product round slowly and say what it is — fabric, sizes, colours, care. Up to 90 seconds." · **Record** · Pick from your phone. Recording uses the phone's camera app, so its own controls and time show (Q10) | Record |
| Empty | Back from the camera with nothing: the sheet as First use | Record |
| Loading | Reading the chosen video's length and size on the phone: "Checking your video…" | — |
| Partial | n/a — a video is used whole (trimming is parked, Q5) | — |
| Success | Preview with its length ("0:42"), **Record again** · **Pick another**, "About {n} MB of data, after we make it smaller on your phone.", "Also show this video to buyers" (off), provider line "Your video is sent to our AI provider to write a suggestion. It counts as one of today's 50." (the second sentence only on a product not yet counted today) · **Use this video** → D3 | Use this video |
| Retryable error | Couldn't read the video on the phone: "Couldn't open that video. Try again, or pick another." | Try again |
| Terminal error | Before upload (R1): "This video is {m:ss}. Videos can be up to 90 seconds — trim it in your phone's gallery, or record a shorter one." · "This video is {n} MB. Videos can be up to 200 MB — record a shorter one." · not a video: "That file isn't a video. Pick a video from your phone." | Pick another |
| Refused | No camera permission: "Your phone has blocked the camera for Bhendi-Bazaar.Com." with the same steps as voice-input V5, and **Pick from your phone** instead | Pick from your phone |
| Stale | n/a — the sheet holds one chosen video until used or closed | — |
| Long content | n/a — fixed words; the data line wraps | — |
| Many items | Picking several: only the first is used, "One video at a time — we used the first." | — |
| Slow | Checking past 3 s: stays "Checking your video…" | — |
| Phone / tablet / desktop | Phone: full-screen sheet, the preview at the phone's width. `md:` a centred dialog. `lg:` the same; Record is absent on a computer without a camera, leaving "Pick a video" | — |

"Also show this video to buyers", turned on: "Buyers will see and hear this on the product page.
Anything said or shown in it — your face, your home, a phone number — they'll see too." (Q2, Q12)

## State matrix — D3 Uploading
| State | What the person sees | Action |
|---|---|---|
| First use | Where D1 was: a thumbnail, "Making it smaller…" then "Uploading your video · {n}%" with a progress bar and **Cancel**. The seller can type, add photos, move between steps or leave the page (R2) | Cancel |
| Empty | n/a — starts only with a video | — |
| Loading | As First use | — |
| Partial | Half uploaded and the app closed or the phone slept: it picks up from where it stopped the next time the app is open, "Carrying on with your video upload · {n}%" (Q8) | — |
| Success | → D4 | — |
| Retryable error | Connection lost: "Upload paused — no connection. It carries on when you're back online." Failed three times: "Couldn't upload your video." **Try again** · Cancel | Try again |
| Terminal error | The server refuses the file (a format it can't read): "We couldn't use this video. Try recording it again in your phone's camera." **Pick another** | Pick another |
| Refused | A limit reached while uploading: the upload stops, the video is deleted, and D1's Refused words show. The product put on sale on another device: carries on; what is found goes to the form only (D5) | Close |
| Stale | n/a — live progress | — |
| Long content | n/a | — |
| Many items | n/a — one video per product at a time | — |
| Slow | A slow connection: "About {n} min left" once the rate is known | Cancel |
| Phone / tablet / desktop | A line under the slots at every size; progress announced each 25% | — |

## State matrix — D4 Watching your video
| State | What the person sees | Action |
|---|---|---|
| First use | "Watching your video… You can carry on — we'll show what we found here." Everything else works; the draft's row in Drafts says "Watching your video…" (Q9) | — |
| Empty | n/a | — |
| Loading | As First use | — |
| Partial | n/a — the read answers once (D5 shows a partial result) | — |
| Success | → D5, where the seller is; elsewhere the draft's row reads "Video read — check what we found" | Open |
| Retryable error | The read failed for a passing reason: "Couldn't read your video just now." **Try again** (the same upload, never a second read while the first may answer) · Add photos instead | Try again |
| Terminal error | n/a — what can't be made out is a D5 result, not a failure | — |
| Refused | The feature switched off after the read started: it was checked and reserved first, so it finishes (ai-listing-assist Q33) | — |
| Stale | Past 15 minutes (the half-price tier's slow end, bulk-photo-drop Q4): "This is taking longer than usual. We'll keep going — check back later." | — |
| Long content | n/a | — |
| Many items | Several drafts each reading a video: each row says so on its own | — |
| Slow | The normal case is minutes; the line stays, with the seller free | — |
| Phone / tablet / desktop | As D3 | — |

## State matrix — D5 What we found
| State | What the person sees | Action |
|---|---|---|
| First use | Title "What we found in your video" · "We watched your video. Here's what we found — check it before we write your listing." · "Use these as photos?" with up to four frames, none ticked, "{n} of 4 ticked", "The clearest moments: {what each shows}." · "What we heard · correct any word" with the words in an editable box, marked as voice-input V4 · voice-input V4's numbers rows · **Write it for me** · "The video stays private and is deleted now that we've read it." (or, shown to buyers: "The video will be in the product's gallery once it's ready.") | Write it for me |
| Empty | Nothing found at all (A8): "We couldn't make much of this video — {it was too dark / nothing was shown clearly / we heard nothing}." **Add photos** · Type a note. The video is deleted unless shown to buyers | Add photos |
| Loading | n/a — shown only once the read is done | — |
| Partial | Frames but no words ("We didn't hear anything — type a note if you like."), or words but no clear frames ("No clear frames — add a photo or two."); what was found is offered (R9) | Write it for me |
| Success | Write it for me: ticked frames become product photos, in the order ticked; the suggestion follows as ai-listing-assist W2–W3 or listing-chat C3. Words unchanged: the read's suggestion is used, no new call. Words corrected: written again from the ticked frames and the corrected words, which counts as the same product (Q13, programme Q31) | — |
| Retryable error | Writing again failed: ai-listing-assist W1's failure words and **Try again** | Try again |
| Terminal error | A photo needed and none ticked or added: Write it for me still works; the draft's minimum asks for a photo afterwards (listing-drafts S3) | — |
| Refused | A product on sale (put on sale meanwhile, or the video added from its edit page): nothing is saved by Write it for me; ticked frames and the suggestion go to the form only, saved with the seller's Save (hld.md D10). Contact details heard: kept in the box, left out of what is sent on (voice-input Q13) | — |
| Stale | Opened days later from Drafts: as found; frames and words are kept with the product for 7 days, then dropped and the line says "What we found has expired — add photos or a new video." (Q9) | Add photos |
| Long content | 90 seconds of speech: the box grows to 5 lines then scrolls, up to 2,000 characters (voice-input Q12); a long frame caption wraps to 2 lines | — |
| Many items | Four frames in a 2 × 2 grid; more photos than the product's photo limit once ticked: "That's {max} photos — untick one to add this." | — |
| Slow | Writing again past 3 s: ai-listing-assist W2 | — |
| Phone / tablet / desktop | Phone: in the chat a full-width message card; in the form the panel. `md:` frames in one row of four. `lg:` the same, beside the preview when open | — |

## D6 Privacy notice
A sentence added to ai-listing-assist's drafted paragraph (W8; its Q28 covers approval), so the
notice names videos before release (R10): "If you add a video to write your listing, it is sent to
our AI provider to be read. Unless you choose to show it to buyers, we keep it privately and delete
it once it has been read." A page of text: First use, Success and Long content are that paragraph;
every other row is n/a — nothing loads, fails or is refused beyond today's page.

## Copy deck
**Link**
- "Add a video instead" · "turn it round and talk" · "This browser can't add a video here. Add photos instead." · "Your video is still being read." · W1's limit words, then "Photos and typing still work."

**A short video**
- "A short video" · "Turn the product round slowly and say what it is — fabric, sizes, colours, care. Up to 90 seconds." · **Record** · "Pick from your phone" · "Pick a video" · "Checking your video…"
- "{m:ss}" · **Record again** · **Pick another** · "About {n} MB of data, after we make it smaller on your phone." · "Also show this video to buyers" · "Buyers will see and hear this on the product page. Anything said or shown in it — your face, your home, a phone number — they'll see too." · **Use this video**
- "Your video is sent to our AI provider to write a suggestion. It counts as one of today's 50."
- "Couldn't open that video. Try again, or pick another." · "This video is {m:ss}. Videos can be up to 90 seconds — trim it in your phone's gallery, or record a shorter one." · "This video is {n} MB. Videos can be up to 200 MB — record a shorter one." · "That file isn't a video. Pick a video from your phone." · "One video at a time — we used the first." · "Your phone has blocked the camera for Bhendi-Bazaar.Com."

**Uploading and watching**
- "Making it smaller…" · "Uploading your video · {n}%" · **Cancel** · "Carrying on with your video upload · {n}%" · "About {n} min left" · "Upload paused — no connection. It carries on when you're back online." · "Couldn't upload your video." · **Try again** · "We couldn't use this video. Try recording it again in your phone's camera."
- "Watching your video… You can carry on — we'll show what we found here." · "Couldn't read your video just now." · "Add photos instead" · "This is taking longer than usual. We'll keep going — check back later."
- Drafts row: "Watching your video…" · "Video read — check what we found"

**What we found**
- "What we found in your video" · "We watched your video. Here's what we found — check it before we write your listing." · "Use these as photos?" · "{n} of 4 ticked" · "The clearest moments: {list}." · "What we heard" · "correct any word" · **Write it for me**
- "The video stays private and is deleted now that we've read it." · "The video will be in the product's gallery once it's ready."
- "We couldn't make much of this video — it was too dark." / "…nothing was shown clearly." / "…we heard nothing." · **Add photos** · "Type a note" · "We didn't hear anything — type a note if you like." · "No clear frames — add a photo or two." · "That's {max} photos — untick one to add this." · "What we found has expired — add photos or a new video."
- Numbers rows and the voice mark: voice-input's words

**Privacy notice sentence**
- "If you add a video to write your listing, it is sent to our AI provider to be read. Unless you choose to show it to buyers, we keep it privately and delete it once it has been read."

## Decisions this UX raised
Logged in [decisions.md](decisions.md) as Q7–Q13.

## Sign-off
Awaiting the owner's skim of all seven parts together (next-steps.md, Stage 1).
