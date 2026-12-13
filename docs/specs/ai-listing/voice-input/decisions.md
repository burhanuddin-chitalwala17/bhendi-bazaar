# Decisions — ai-listing/voice-input

- **Verified:** 2026-12-13

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones (ADR-0062).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids. The
> programme's decisions (../decisions.md) bind here and are not repeated.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | How long may a note be? | Two minutes | Owner | 2026-12-13 | Enough to describe a product; bounds cost and upload size on a phone. Was: open, recommended | decided |
| Q2 | How long is a recording kept? | Deleted as soon as it is written out | Owner | 2026-12-13 | A seller's voice is personal data; nothing needs it after the text exists (hld.md D12). Was: open, recommended | decided |
| Q3 | Can the seller correct what was written out? | Yes, before it is used | Claude · reversible | 2026-12-13 | Mishearings are common in mixed languages; the seller is the only one who knows what they said | decided |
| Q4 | A voice note per product in the bulk queue? | Not in this feature | Claude · reversible | 2026-12-13 | Adds a recording to every group; the chat and notes box come first | parked |
| Q5 | What does writing out a note cost, and on which tier? | For the TRD: Google's audio price for the chosen Flash model, unverified so far; on the half-price tier the owner chooses for background work (bulk-photo-drop Q4) | Claude · reversible | 2026-12-13 | Audio is priced apart from text and images; the second review couldn't confirm it | open |
| Q6 | Where is a voice note recorded and corrected? | In the box it is for: the box becomes the recorder (bin and send only), and the written-out words land back in the same box to correct. No separate sheet or screen | Owner | 2026-12-13 | The owner's call from the prototype: fewer buttons and no screens to move between; the words end up exactly where they are used | decided |

## Parked (Later)
- Q4 — Voice notes in the bulk queue: BACKLOG, Phase 12.
