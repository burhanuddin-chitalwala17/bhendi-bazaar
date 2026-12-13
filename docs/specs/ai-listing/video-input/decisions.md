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

## Parked (Later)
- Q4 — Videos in the bulk queue: BACKLOG, Phase 12.
- Q5 — In-app video editing: BACKLOG, Phase 12.
