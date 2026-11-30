# Decisions — social-selling/inbox-instagram

- **Verified:** 2026-11-30

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented
> ones
> ([ADR-0062](../../../adr/0062-a-decision-is-replaced-until-it-is-implemented-and-superseded-after.md)).
> Owner decides money, policy, irreversible data, external commitments, taste. Claude decides the
> rest, marked `Claude · reversible`. Ids here are this subfeature's own; "parent Qn" means
> [../decisions.md](../decisions.md). Binding here from the parent: Q2, Q7, Q34, Q36, Q63.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q2 | What is an Instagram conversation, and what appears in it? | A DM thread is one conversation; each top-level comment with its replies is another, grouped under its post with the post's thumbnail and caption start. Comments come from every post and reel of the account, however published, but only while the account is public (Meta sends no comment webhooks for a private account, and the tab says so). The shop's own replies made in the Instagram app arrive as echoes and show as "From the Instagram app" | Claude · reversible | 2026-11-06 | Matches inbox-core Q2; a shop answers comments one by one | decided |
| Q9 | What happens to the inbox when the account is disconnected or removes our app? | Conversations stay readable; replies say Reconnect; the 90-day retention clock starts at disconnect (parent Q34) and stops if the same account reconnects | Claude · reversible | 2026-11-06 | Parent Q34 | decided |
| Q11 | How does unit 1 land a story reply, a story mention and a seen event? | A story reply is one TEXT row carrying the story's picture as its `attachmentRef` and the label "Replied to your story" (D1's "first bubble" is drawn from that row, not a second row); a mention keeps its picture on its named line; the label stays when Instagram stops serving the picture (hazard: expired story). A seen event is a READ status on the one message Meta names; earlier messages keep their own state, as Instagram names only the newest seen | Claude · reversible | 2026-11-25 | One platform message stays one row and one dedupe key; `Message.label` widens from "unshowable" to "what it answers" (schema comment updated). Marking every older message READ would be a second write path for statuses, outside inbox-core's one conditional statement | implemented (unit 1) |
| Q12 | How does unit 2 send a private reply, and who draws the Instagram-specific thread? | A private reply is a member's row in the person's DM thread (made if new), `refersTo` the top comment, queued without the 7-second hold: the comment thread's `privateReplySentAt` claim, the DM thread and the row are one transaction, so a second is refused before anything is called, and Undo would have to hand the one claim back. A failed one keeps the claim; Try again re-sends the same row. The job skips the DM's window for it (a new DM thread has none) and Instagram, not a re-check, closes the 7 days at send. Hiding is a direct call from the request, stored only once Instagram says done. The reply box's switch, ⋯ Hide and "Answered by DM" read `actions`, `privateReply` and `hidden` from `ThreadDTO`; no unit of this TRD draws them, so they land with the inbox thread UI (inbox-core U5) | Claude · reversible | 2026-11-30 | ux journey 3 sends at once ("Send DM" → "Answered by DM"); one conditional claim is the only guard, as Q11 keeps one write path. The TRD's Delivery lists behaviour only | implemented (unit 2) |
| Q13 | Whose DM does a private reply open when a reply to a comment arrived before the comment itself? | The top comment's author's. A comment thread's person is set by its top comment whenever that lands (`startsThread` on intake), and no private reply is allowed until it has ("This comment hasn't reached your inbox yet."); the DM still goes by `comment_id` either way | Claude · reversible | 2026-11-30 | Review of unit 2: the thread was keyed on whoever's fact came first, so the DM, and later its echo, could be filed under a replier's or the shop's own id | implemented (unit 2) |

## Parked (Later)
- Story mentions and story replies as their own kind (parent Q36).
- Live comments (parent Q36).

## Merged ids
Absorbed in the 2026-11-21 audit; read the id on the right.
Q1 → parent Q36 · Q3 → parent Q36 · Q4 → parent Q36 · Q5 → parent Q36 · Q6 → parent Q2 · Q7 → Q2 · Q8 → Q2 · Q10 → Q2
