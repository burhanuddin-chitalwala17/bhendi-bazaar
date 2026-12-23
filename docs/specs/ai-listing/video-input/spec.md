# Spec — video-input

- **Summary:** A short video of the product, with the seller talking, gives the suggestion its details and offers its best frames as photos
- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** content, listing, catalog
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-23
- **References:** [decisions.md](decisions.md), [ux.md](ux.md), [../decisions.md](../decisions.md), [../hld.md](../hld.md), trd.md, [ai-listing-assist](../ai-listing-assist/), [voice-input](../voice-input/), [product-video](../../product-video/), [ADR-0039](../../../adr/0039-video-is-stored-in-our-object-store-and-transcoded-by-the-worker.md)

> Requirements and product approach only. Technical approach lives in trd.md.

## What this feature is
On the photo sheet, the seller can add a short video instead of, or as well as, photos: turning the
product round and saying what it is. The platform reads it in the background, writes the suggestion
from what it sees and hears, and offers its clearest frames as photos.

## Why
Many home sellers already film reels and WhatsApp videos, and find one clip easier than four careful
photos. A video turning the product round while the seller talks shows every angle and says the
details in one go: photos and a voice note together, with less to do.

## Requirements
- R1 — The photo sheet offers "Add a video instead" (ux.md, Q7) beside the photo slots, to record one or pick one from the
  phone. A video is at most 90 seconds and 200 MB, as product videos are today (product-video); past
  either, the seller is told the limit before anything uploads.
- R2 — Before upload the seller sees roughly how much data it will use. The video is made smaller on
  the phone and uploads with progress and retry, carrying on if they leave the screen.
- R3 — While it is read the seller sees "Watching your video…" and can keep working; reading happens
  in the background, usually within a few minutes (bulk-photo-drop Q4).
- R4 — From the video the platform suggests what ai-listing-assist suggests from photos — a name, a
  description, up to five key points and a category — under the same rules: only what it sees or
  hears, never price, stock, weight, brand or the type's questions, never replacing what the seller
  typed, marked until checked, never a contact detail (ai-listing-assist R2–R7, R14).
- R5 — What the seller said in the video is written out in the language they spoke and shown for them
  to correct before it is used, as a voice note is (voice-input R3, R5).
- R6 — Up to four of the video's clearest frames are offered as photos; the seller ticks the ones to
  keep, and only those become product photos (Q3).
- R7 — "Also show this video to buyers" is off unless the seller turns it on (Q2). Off, the video is
  private and deleted once read, as voice notes are (voice-input R6). On, it joins the product's
  gallery as product videos do today, after it is read.
- R8 — A video counts as one suggestion against the shop's limits, and its cost against the shop's and
  the platform's spend (programme Q4, Q29, Q38); when suggestions are paused or the AI listing feature
  is off, the option explains that and photos still work (programme Q41).
- R9 — When a video can't be read — too dark, nothing shown, nothing heard, the service down — the
  seller is told plainly, keeps any frames that were found, and can add photos or type instead.
- R10 — Before release, the privacy notice says that product videos are sent to an AI provider to
  write suggestions and are deleted after unless shown to buyers (ai-listing-assist R15).

## Product acceptance
Judged on a phone (~360px) first.
- A1 — "Add a video" shows on the photo sheet; a video over 90 seconds, or over 200 MB, is refused with the limit
  before upload (for example a 2-minute video).
- A2 — A 40-second video shows its data use before upload, and an upload stopped by closing the app
  picks up where it stopped when the app is opened again (Q8).
- A3 — While it is read, the seller can type notes and move between steps.
- A4 — A video turning a blue kurta round while the seller says "cotton hai, M L XL" gives a
  suggestion mentioning cotton and the sizes, and nothing it didn't see or hear.
- A5 — What was said is shown in the language spoken, correctable, before it is used; a price heard in
  it is shown back to confirm.
- A6 — Four frames are offered; ticking two adds exactly two product photos.
- A7 — With "Also show this video to buyers" off, the video can't be found anywhere after it is read;
  with it on, it plays in the product's gallery.
- A8 — A dark, silent video says it couldn't be read and offers photos or typing.
- A9 — A video uses one of the shop's 50 a day; with suggestions paused, the option explains it and
  photos still work.
- A10 — The privacy notice names videos before release.

## Scope
- **Outcome:** a seller can list a product from one short video.
- **In:** R1–R10, A1–A10. Has UI: `ux-start` next. Built seventh, after voice-input (programme Q44).
- **Later:** a video per product in the bulk queue (Q4); editing or trimming the video in the app (Q5).

## Open questions
None (Q6 decided by the TRD's first check).
