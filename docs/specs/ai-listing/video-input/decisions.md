# Decisions — ai-listing/video-input

- **Verified:** 2026-12-13

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's decisions (../decisions.md) bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | How long and large may a video be? | 90 seconds and 200 MB, the limits product videos already have | Claude · reversible | 2026-12-13 | One set of limits for every video the seller adds; the worker is already sized for them (product-video, ADR-0039) | decided |
| Q2 | Is the video shown to buyers? | Only if the seller turns on "Also show this video to buyers"; off by default, the video is private and deleted once read | Owner | 2026-12-13 | A video made for the suggestion often shows the seller's face, home and voice; showing it is the seller's deliberate choice, as uploading a product video is today. Was: open, recommended | decided |
| Q3 | Are frames from the video used as photos? | Up to four clearest frames offered; only the ones the seller ticks become photos | Claude · reversible | 2026-12-13 | A product needs a photo to go on sale (programme Q12); a seller with only a video would otherwise be stuck | decided |
| Q4 | A video per product in the bulk queue? | Not in this feature | Claude · reversible | 2026-12-13 | One product first; bulk already has its own photo flow | parked |
| Q5 | Trimming or editing the video in the app? | Not in this feature | Claude · reversible | 2026-12-13 | The phone's own editor does this; a new tool is a different outcome | parked |
| Q6 | What does reading a video cost, at which resolution and frame rate, on the Flex tier? | For the TRD, from Google's current video pricing; the second review couldn't verify it. Estimated ₹1–2.5 for a minute | Claude · reversible | 2026-12-13 | Video is billed per second of frames and sound; the resolution choice moves the cost about threefold | open |
| Q7 | Where does the form offer a video for reading? | "Add a video instead" in the Write it for me panel, as in the chat's photo sheet. The step's own "Add video" stays as today: a video for buyers, not read | Claude · reversible | 2026-12-13 | One place to start a suggestion in each surface; today's upload keeps its meaning | decided |
| Q8 | A2 says the upload "carries on after the app is closed". Can it? | Not on the web: a closed page can't upload. It picks up from where it stopped the next time the app is open; A2 reads so | Claude · reversible | 2026-12-13 | A browser gives no reliable background upload; resuming loses nothing the seller did | decided |
| Q9 | The seller leaves while the video is read. Where does the result wait? | With the product: the draft's row in Drafts says "Watching your video…" then "Video read — check what we found", and opening it shows D5. Kept 7 days, then dropped | Claude · reversible | 2026-12-13 | Reading takes minutes on the half-price tier; the seller shouldn't have to wait on the page | decided |
| Q10 | Record in the app or in the phone's camera? | The phone's camera app, through the browser's file picker; picking from the gallery beside it | Claude · reversible | 2026-12-13 | The camera app is what the seller already films reels with; an in-app recorder is a new tool to build and support | decided |
| Q11 | A video when photos are already added? | Both are used: the read sees the video and the photos already there, and ticked frames are added after them | Claude · reversible | 2026-12-13 | Nothing the seller added is set aside (R4's "never replacing") | decided |
| Q12 | Turning on "Also show this video to buyers": is the seller warned? | Yes: "Anything said or shown in it — your face, your home, a phone number — they'll see too." The shown video is not edited, as today's product videos aren't | Claude · reversible | 2026-12-13 | Q2 made showing the seller's deliberate choice; the warning makes it informed. Programme Q9's worry about phone numbers is why it is said plainly | decided |
| Q13 | Write it for me after the read: a new call? | Not when the words are unchanged: the read's suggestion is used. Corrected words: written again from the ticked frames and corrected words, counting as the same product (programme Q31) | Claude · reversible | 2026-12-13 | A correction should change the listing; an unchanged read is already paid for | decided |

## Parked (Later)
- Q4 — Videos in the bulk queue: BACKLOG, Phase 12.
- Q5 — In-app video editing: BACKLOG, Phase 12.
