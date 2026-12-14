# Spec — voice-input

- **Summary:** A spoken note in the seller's language feeds the same draft as typed words
- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** content, listing
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-13
- **References:** [decisions.md](decisions.md), [ux.md](ux.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), trd.md, [ai-listing-assist](../ai-listing-assist/), [listing-chat](../listing-chat/)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
A microphone beside every place a seller describes a product. They speak — in English, Hindi,
Gujarati, Urdu or Hinglish — see what they said written out, correct it if needed, and it is used
exactly as if they had typed it.

## Why
Many of our sellers describe a product easily out loud and slowly on a keyboard, and more easily in
their own language than in English. Speaking for thirty seconds gives the suggestion and the chat
more to work with than a typed line, and asks nothing of a seller who finds typing hard.

## Requirements
- R1 — A microphone button sits in the "Write it for me" notes box, in the chat's message box, and
  beside any typed answer in a question card.
- R2 — Tapping it turns the box itself into the recorder: the seller sees the time and that sound is
  being heard, and has two buttons, delete to start over and send to finish. No new screen opens. A
  note is at most two minutes; at the limit it sends itself and says so (Q1, Q6).
- R3 — After sending, the box shows "Writing out your note…", then what they said lands in the same
  box, written in the language and script they spoke and marked as written from their voice, for
  them to correct there before it is used (Q3).
- R4 — The written note is used exactly as typed words are: as the notes for a suggestion, or as a
  chat answer read into the question's answers and shown back to confirm (ai-listing-assist R1,
  listing-chat R5).
- R5 — Numbers, prices, sizes and quantities heard in a note are shown back to confirm, or the seller
  is asked to type them (programme Q18).
- R6 — The recording is private: no buyer, no other shop and no media library ever sees or hears it,
  and it is deleted once written out (programme Q9; hld.md D12; Q2).
- R7 — Contact details spoken in a note never reach a suggestion (programme Q35).
- R8 — When the microphone is not allowed, the seller is told how to allow it on their phone, and that
  they can still type or use their keyboard's own microphone.
- R9 — Without a connection the recording waits on the device and is sent when the connection
  returns; the seller can keep working meanwhile.
- R10 — When a note can't be written out (too quiet, too noisy, nothing said, the service down), the
  seller is told plainly and offered to try again or type.
- R11 — Writing out a note counts in the shop's and the platform's AI spend, not as a product
  (programme Q38, Q30); when suggestions are paused or the AI listing feature is off, the microphone
  explains that and typing still works (programme Q41).
- R12 — Before release, the privacy notice says that spoken notes are sent to an AI provider to be
  written out and are deleted after (ai-listing-assist R15).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — The microphone shows in the notes box, the chat and a question card's typed answer.
- A2 — Tapping the microphone turns the notes box into the recorder, with no new screen; a 40-second
  note in Gujarati lands in the box written in Gujarati, and a word corrected there is what is used.
- A3 — At two minutes the note sends itself and says it reached the limit; the bin discards a note
  and returns the box as it was.
- A4 — A spoken note leads to the same suggestion as the same words typed.
- A5 — "Price dedh sau" in a note is shown back as "₹150?" to confirm.
- A6 — After a note is written out, its recording can't be found anywhere, including the media
  library.
- A7 — A phone number spoken in a note doesn't appear in the suggestion.
- A8 — With the microphone blocked, the seller sees how to allow it and can still type.
- A9 — A note recorded offline is sent when the connection returns, and the seller works on
  meanwhile.
- A10 — A silent note says nothing was heard and offers to try again or type.
- A11 — With suggestions paused, the microphone explains it and typing works.
- A12 — The privacy notice names spoken notes before release.

## Scope
- **Outcome:** a seller can describe a product by speaking instead of typing.
- **In:** R1–R12, A1–A12. Has UI: `ux-start` next.
- **Later:** a voice note per product in the bulk queue (Q4); keeping recordings (Q2); a buyer-facing
  voice note stays parked (programme Q9).

## Open questions
None (Q5 decided by the TRD's first check).
