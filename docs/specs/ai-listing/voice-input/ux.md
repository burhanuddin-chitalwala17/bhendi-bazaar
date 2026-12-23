# UX — ai-listing/voice-input

- **Status:** Signed off
- **Verified:** 2026-12-23
- **Prototype:** the programme's, signed off (programme Q43): https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN ·
  source [../prototype/](../prototype/). Screens this part uses: **19 · Recording a voice note**
  (`Voice.dc.html`), **20 · What you said, in the box** (`VoiceText.dc.html`), and the boxes it sits
  in: **3 · Photos and a few words** (the notes box), **2 · New product chat** (the message box,
  "Type it or speak it."), **5 · Question card** (its "Other" answer). No new screen was drawn.
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [../decisions.md](../decisions.md),
  [../hld.md](../hld.md) D6, D7, D12, [../ai-listing-assist/ux.md](../ai-listing-assist/ux.md) W1 and
  W8, [../listing-chat/ux.md](../listing-chat/ux.md) C1, C2, C4, C5

> Phone first (~360px). Voice is a way of filling a box, not a screen: the box becomes the recorder,
> and what was said lands back in it to correct (Q6). From then on the words are typed words and go
> exactly where typing goes (R4): this part ends at the box. Nothing is greyed out (ADR-0053): a
> microphone that can't be used says why on tap, and typing always works.
>
> Writing out runs as a job (hld.md D7). Whether it takes seconds (standard price) or can take
> minutes was the owner's Q15: the standard price, so seconds. The screens still hold if a note is slow — the seller
> carries on, and the words land in the box when they are ready, even after leaving the page (Q17).
>
> No UI, by design: R6 and A6 — the recording is never listed, played or shown anywhere; the private
> store and its deletion are the TRD's. The same microphone appears in the team's form (listing-drafts
> S9); what a team member speaks counts against the shop's limits, as Write it for me does there.

## Screens
| # | Screen | Where | Reached by | Serves | Prototype |
|---|---|---|---|---|---|
| V1 | Microphone | A button inside three boxes: the notes box (ai-listing-assist W1, listing-chat C2), the chat's message box (listing-chat C1) and a question card's "Other" box (listing-chat C4) | Always there | R1, R8, R11 | 3, 2, 5 |
| V2 | Recording | The same box, turned into the recorder | Tap V1 | R2 | 19 |
| V3 | Writing out | The same box | Send, or the two-minute limit | R3, R9, R10 | 20 (before) |
| V4 | What you said | The same box, with the words to correct | Written out | R3–R5, R7 | 20 |
| V5 | Allow the microphone | Sheet over the page | Tap V1 when the microphone is blocked | R8 | — (described here) |
| V6 | Privacy notice | ai-listing-assist W8's paragraph, one sentence added | Footer → Privacy | R12 | — (today's page) |

## Journeys
1. **Speak instead of typing, in the form (A2, A4, A5, A6).** Product form, Photos and video →
   the "Write it for me" panel → the notes box's microphone → the browser asks for the microphone
   (first time only) → Allow → the box becomes the recorder: a moving level, "0:38 of 2:00 ·
   listening", "Speak in English, Hindi, Gujarati, Urdu or Hinglish. Tap the arrow when you're done,
   or the bin to start over.", bin · send → speaks for 40 s in Gujarati → send → "Writing out your
   note…" → the Gujarati words in the box, and under it "Written from your voice note — correct any
   word. Your recording has been deleted." and "We heard some numbers — check them:" "Price, per
   piece · ₹150" **Yes** · Type it → fixes one word in the box → **Yes** puts ₹150 in Price →
   **Write it for me** uses the corrected words, exactly as if typed.
2. **Speak in the chat (A1).** listing-chat C1, first message ends "Type it or speak it." → the
   message box's microphone → records → send → the words land in the message box, marked → the
   seller reads, corrects, taps send → the chat reads it as a typed message (listing-chat R5), and a
   price heard goes to the numbers card (listing-chat C5) to confirm.
3. **Answer a question by voice.** Question card → **Other** → its box's microphone → "Machine wash
   cold, no bleach" → lands in the box → send → read as the answer, shown back to confirm
   (listing-chat C4).
4. **Too long, or start over (A3).** At 1:45 "15 seconds left" → at 2:00 the note sends itself:
   "That's two minutes, so we sent it." Or the bin at any point → the box is back as it was, with
   whatever was typed before.
5. **It goes wrong (A8, A9, A10).** The microphone was blocked → V5, how to allow it, and **Type
   instead**. Offline → the note waits on the phone: "No connection. Your note is saved on this
   phone and will be written out when you're back online." → the seller carries on with photos →
   connection back → written out → lands in the box. Leaves the page while it is written out → opens
   the product later on a computer → the words are in the box, marked (Q17). Silence → "We didn't hear anything. Try again
   closer to the phone, or type it." **Try again** · Type instead.
6. **Paused (A11).** Suggestions paused for the month → tap the notes box's microphone → "Write it
   for me is paused until 1 {month}. You can still type, or use your keyboard's own microphone." →
   types; the form and the question cards work as ever.

## State matrix — V1 Microphone
| State | What the person sees | Action |
|---|---|---|
| First use | A microphone button inside the box, at its right edge (`aria-label` "Speak instead of typing"); the box's hint already names the languages. The first tap asks the browser for the microphone; the browser's own question is the first-use explanation | Tap |
| Empty | n/a — the button is always present in the three boxes | — |
| Loading | n/a — nothing loads until it is tapped | — |
| Partial | Words typed already: the button stays; spoken words are added after what is typed (Q7) | Tap |
| Success | Tap → V2 | — |
| Retryable error | The browser's microphone didn't start (busy in another app): "Your microphone is in use by another app. Close it and try again." | Try again |
| Terminal error | A browser that can't record here: "This browser can't record a voice note. Type it, or use your keyboard's own microphone." | Close |
| Refused | Blocked: V5. The box's words can't be read right now (Q8): the box's own refusal, then "You can still type, or use your keyboard's own microphone." In the notes box, ai-listing-assist W1's words: "You've used today's 50. More from midnight." · "You've used this month's suggestions. More from 1 {month}." · "Write it for me is paused until 1 {month}." · "Write it for me isn't available right now." In the chat's message box and a card's Other box, whenever the chat can't read typed words, listing-chat's: "Suggestions are paused, so I can't read typed answers right now — tap an answer above." · "Typed answers can't be read right now — tap an answer above." Another note still being written out in this box: "Your last note is still being written out." | Close |
| Stale | Limits are read when the box opens and again on tap (as ai-listing-assist W1) | — |
| Long content | n/a — an icon button | — |
| Many items | n/a — one per box | — |
| Slow | The browser's own prompt may wait on the seller; nothing shows from us until they answer | — |
| Phone / tablet / desktop | Phone: 44 px target inside the box. `md:` the same. `lg:` the same; a computer without a microphone gets the Retryable or Terminal line | — |

## State matrix — V2 Recording
| State | What the person sees | Action |
|---|---|---|
| First use | The box is the recorder (Q6): a moving sound level, "{m:ss} of 2:00 · listening", "Speak in English, Hindi, Gujarati, Urdu or Hinglish. Tap the arrow when you're done, or the bin to start over.", bin (`aria-label` "Start over") and send (`aria-label` "Send"); nothing else on the page moves | Send |
| Empty | Five seconds with no sound: "We can't hear you — speak closer to the phone." (recording carries on) | — |
| Loading | The first half-second while the microphone starts: "Starting…" | — |
| Partial | Recording interrupted — a call, the screen locked, the app left: it stops and keeps what it has: "Recording stopped at {m:ss}." bin · send | Send |
| Success | Send → V3. The bin → the box as it was | — |
| Retryable error | The microphone dropped mid-note (headset unplugged): it stops and keeps what it has: "The microphone stopped at {m:ss}." bin · send | Send |
| Terminal error | n/a — a failure here keeps what was recorded (Partial) | — |
| Refused | Leaving the page while recording: "Discard your voice note?" **Discard** · Keep recording (Q10). Tapping Write it for me, Add photos or the chat's send while recording: "Send or bin your voice note first." (Q19) | Keep recording |
| Stale | n/a — live | — |
| Long content | At 1:45 "15 seconds left"; at 2:00 it sends itself (Q1): V3 with "That's two minutes, so we sent it." | — |
| Many items | n/a — one note at a time per box | — |
| Slow | n/a — recording is on the device | — |
| Phone / tablet / desktop | The box keeps its size at every width; `lg:` the keyboard's Enter sends, Escape is the bin. The level meter has the text "listening" beside it; the time is announced each 30 s and "15 seconds left" at once (`aria-live` polite) | — |

## State matrix — V3 Writing out
| State | What the person sees | Action |
|---|---|---|
| First use | Under the box: "Writing out your note…" with a progress line. The box stays usable: anything typed meanwhile stays, and the words are added after it when they land (Q7). The rest of the page works | — |
| Empty | n/a — a sent note has sound in it; a silent one is Terminal | — |
| Loading | As First use | — |
| Partial | Some of it heard: the words heard land (V4) with "We couldn't make out all of it — add anything missing." | — |
| Success | → V4; focus moves to the box and "Your note is written out" is announced | — |
| Retryable error | The job failed for a passing reason: "Couldn't write out your note just now." **Try again** (sends the same recording, still on the phone; it never starts a second job while the first may still answer, Q16) · Type instead. Offline at send: "No connection. Your note is saved on this phone and will be written out when you're back online." — sent by itself when the connection returns (R9) | Try again |
| Terminal error | Nothing heard: "We didn't hear anything. Try again closer to the phone, or type it." Too noisy: "It was too noisy to make out. Try somewhere quieter, or type it." Either way the recording is deleted (Q14) | Try again |
| Refused | A limit reached between recording and sending: V1's Refused words for this box; the recording is deleted from the phone. The feature switched off after the job started: the job was checked and reserved before it began, so it finishes and the words land (as ai-listing-assist Q33) | Close |
| Stale | The seller leaves the page while it is written out: the words are kept with the product and land in the same box, marked, when it is next opened — on any device, by anyone who may edit it — then are cleared from where they were kept (Q17). Waiting offline instead: Q11 | — |
| Long content | n/a — the note's length is bounded at recording | — |
| Many items | n/a — one per box | — |
| Slow | Past 10 s: "Still writing it out — carry on, your words will appear here." It stays until the job answers (normally seconds, Q15); leaving is safe (Stale) | — |
| Phone / tablet / desktop | Under the box at every size; the progress line has the text "Writing out your note" for screen readers | — |

## State matrix — V4 What you said
| State | What the person sees | Action |
|---|---|---|
| First use | The words in the box, in the language and script spoken (Hinglish in English letters), selected-free and ready to edit, marked with a small voice icon; under the box "Written from your voice note — correct any word. Your recording has been deleted." | Edit |
| Empty | n/a — an empty result is V3's Terminal | — |
| Loading | n/a — the words arrive whole | — |
| Partial | Numbers heard (R5, programme Q18; Q18 here). In the form, under the box: "We heard some numbers — check them:" then one row each, as listing-chat C5's rows: "Price, per piece · ₹150" **Yes** · Type it; "In stock · {n} pieces" **Yes** · Change; "Packed weight · {g} g" **Yes** · Change. **Yes** fills that field (the seller's own confirmation); **Type it** / **Change** opens that field, focused and empty. A price for a set: "₹500 for the set of 3, or ₹500 each?" with both as answers (listing-chat Q16). Unusual for the category: "₹{x} is unusual for {category}. Type it again to be sure." The rows stay until answered, whatever is edited in the box: they say what was heard. In the chat the numbers go to the numbers card instead (listing-chat C5). Sizes, colours and the like are words, used as the notes are | Yes |
| Success | The words are typed words from here (R4): **Write it for me**, the chat's send, or the card's send uses what is in the box now, corrections included | — |
| Retryable error | n/a — nothing is sent from here until the seller sends | — |
| Terminal error | n/a — as Retryable | — |
| Refused | Contact details heard — a phone number, email, UPI id, handle or link (R7): the words stay as written in the box (Q13); what is sent on is cleaned, and the line the box already uses for this says so where the suggestion or the chat's reply lands (ai-listing-assist Q25, listing-chat C1) | — |
| Stale | The seller edits: the voice mark stays until the box is cleared or every word in it has been retyped | — |
| Long content | A full two minutes: the box grows to 5 lines then scrolls; up to 2,000 characters in each of the three boxes (Q12). Added to a box already nearly full, the words land whole and the counter reads "{n}/2000 — shorten it to 2,000" in the error colour; Write it for me or send then says "Shorten your note to 2,000 characters first." Urdu reads right to left in the box | — |
| Many items | Several numbers heard: up to three lines (price, stock, packed weight); a second price heard: "We heard two prices, ₹150 and ₹500. Type the price." | Type it |
| Slow | n/a — on the device | — |
| Phone / tablet / desktop | As the box; the number rows sit under it at every size and are announced when they appear | — |

## State matrix — V5 Allow the microphone
| State | What the person sees | Action |
|---|---|---|
| First use | Sheet "Allow the microphone" · "Your phone has blocked the microphone for Bhendi-Bazaar.Com." Then for the seller's browser: Chrome "Tap the lock beside the address, then Permissions, then Microphone: Allow." · Safari "Tap aA beside the address, then Website Settings, then Microphone: Allow." · then "You can still type, or use your keyboard's own microphone." **Try again** · Type instead | Try again |
| Empty | n/a — opens only when the microphone is blocked | — |
| Loading | n/a — text | — |
| Partial | n/a — allowed or not | — |
| Success | Try again with the microphone now allowed → V2 | — |
| Retryable error | Try again still blocked: the sheet stays, its first line "Still blocked. Follow the steps above, then try again." | Try again |
| Terminal error | A browser we have no steps for: "Open your browser's settings for this site and allow the microphone." with **Try again** · Type instead | Try again |
| Refused | n/a — this sheet is itself the refusal's explanation | — |
| Stale | n/a — rebuilt on each tap | — |
| Long content | Steps wrap; at most three lines each | — |
| Many items | n/a | — |
| Slow | n/a | — |
| Phone / tablet / desktop | Phone bottom sheet; `md:` up a centred dialog | — |

## V6 Privacy notice
A sentence added to ai-listing-assist's drafted paragraph (W8; its own Q28 covers approval), so the
notice names spoken notes before release (R12): "If you speak a note instead of typing, the recording
is sent to our AI provider to be written out. As above, the provider does not use it to train or improve its models and keeps a copy only for a limited time, to detect misuse. We keep it privately, never show it to anyone, and
delete it once it has been written out or can't be." The provider claims are true only for a paid
Gemini key (Q46 of ai-listing-assist, 2026-12-23). A page of
text: First use, Success and Long content are that paragraph; every other row is n/a — nothing loads,
fails or is refused beyond today's page.

## Copy deck
**Microphone**
- `aria-label` "Speak instead of typing" · "Your microphone is in use by another app. Close it and try again." · "This browser can't record a voice note. Type it, or use your keyboard's own microphone."
- The box's own refusal (ai-listing-assist W1, listing-chat C1/C4 words), followed by "You can still type, or use your keyboard's own microphone." · "Your last note is still being written out."

**Recording**
- "Starting…" · "{m:ss} of 2:00 · listening" · "Speak in English, Hindi, Gujarati, Urdu or Hinglish. Tap the arrow when you're done, or the bin to start over." · `aria-label` "Start over" · `aria-label` "Send"
- "We can't hear you — speak closer to the phone." · "15 seconds left" · "That's two minutes, so we sent it." · "Recording stopped at {m:ss}."
- "The microphone stopped at {m:ss}." · "Send or bin your voice note first."
- "Discard your voice note?" · **Discard** · "Keep recording"

**Writing out**
- "Writing out your note…" · "Still writing it out — carry on, your words will appear here." · "Your note is written out" (announced) · "Couldn't write out your note just now." · **Try again** · "Type instead"
- "No connection. Your note is saved on this phone and will be written out when you're back online."
- "We didn't hear anything. Try again closer to the phone, or type it." · "It was too noisy to make out. Try somewhere quieter, or type it."

**What you said**
- "Written from your voice note — correct any word. Your recording has been deleted." · "We couldn't make out all of it — add anything missing."
- "We heard some numbers — check them:" · "Price, per piece · ₹{x}" · "In stock · {n} pieces" · "Packed weight · {g} g" · **Yes** · "Type it" · "Change" · "₹{x} for the set of {n}, or ₹{x} each?" · "₹{x} is unusual for {category}. Type it again to be sure." · "We heard two prices, ₹{x} and ₹{y}. Type the price."
- "{n}/2000 — shorten it to 2,000" · "Shorten your note to 2,000 characters first."

**Allow the microphone**
- "Allow the microphone" · "Your phone has blocked the microphone for Bhendi-Bazaar.Com." · "Tap the lock beside the address, then Permissions, then Microphone: Allow." · "Tap aA beside the address, then Website Settings, then Microphone: Allow." · "Open your browser's settings for this site and allow the microphone." · "Still blocked. Follow the steps above, then try again." · "You can still type, or use your keyboard's own microphone." · **Try again** · "Type instead"

**Elsewhere**
- listing-chat's first message gains "Type it or speak it." (prototype 2)
- Privacy notice sentences: "If you speak a note instead of typing, the recording is sent to our AI provider to be written out. As above, the provider does not use it to train or improve its models and keeps a copy only for a limited time, to detect misuse. We keep it privately, never show it to anyone, and delete it once it has been written out or can't be."

## Decisions this UX raised
Logged in [decisions.md](decisions.md) as Q7–Q19; Q15 decided by the owner.

## Sign-off
Signed off by owner, 2026-12-13 — all seven ai-listing parts together (next-steps.md, Stage 1).
