# Decisions — social-selling/whatsapp-status-kit

- **Verified:** 2026-11-30

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented
> ones
> ([ADR-0062](../../../adr/0062-a-decision-is-replaced-until-it-is-implemented-and-superseded-after.md)).
> Owner decides money, policy, irreversible data, external commitments, taste. Claude decides the
> rest, marked `Claude · reversible`. Ids here are this subfeature's own; "parent Qn" means
> [../decisions.md](../decisions.md). Binding here from the parent: Q18, Q26, Q51, Q66.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q2 | How do the file and caption reach the phone? | The image is a 1080×1920 (9:16) JPEG made from the library asset, fitted without cropping on a plain background when the photo is not portrait. Share sends the file with the caption as text, and copies the caption first ("Caption copied — paste it on your Status"), since some phones drop shared text; Copy caption sits beside it. Where the device cannot share files (desktop, old browsers) it offers Download image and Copy caption, with "Open this on your phone to share it to Status" | Claude · reversible | 2026-11-06 | The share sheet drops text for some apps; a copied caption always survives | decided |
| Q4 | When is a Status done, and what if it is not? | At the post's time one "post due" event goes to notifications, naming every handoff due (failures are post-composer's "post failed"). The destination stays Ready for Status until the shop taps "I've posted it" after sharing; after 24 hours unposted it reads "Not posted · was due <time>", still shareable, with Mark as skipped | Claude · reversible | 2026-11-06 | We cannot see WhatsApp; the shop's word is the only signal, and pretending otherwise would lie | decided |
| Q7 | Does the kit need WhatsApp connected? | No: it works for any shop. It shows as a destination whether or not connect-whatsapp is done | Claude · reversible | 2026-11-06 | The share goes from the shop's own phone | implemented (unit 1) |
| Q9 | How does a due Status reach the shop on time, before in-app or push alerts exist? | An email to the shop's members at the due minute, beside the badge, sent through notifications-core as a channel plug, so push replaces it by adding a plug and changing which channel an at-once alert takes, with no change here | Owner | 2026-11-22 | The owner keeps email to a minimum and wants push soon; email is the only timely channel today | implemented (unit 1) |
| Q10 | Does a carousel go to Status? | Yes: every picture is made at 9:16 and they are shared together, each its own Status; only a mix of pictures and video is refused, as for every destination | Claude · reversible | 2026-11-30 | Refusing a carousel would show "This can't be posted here" for a post WhatsApp takes; the share sheet takes several files | implemented (unit 1) |
| Q11 | Where is the Status picture kept? | Not on `PostDestination` (the TRD's `renditionId`): the rendition is recorded against the asset under the `whatsappStatus` surface, and the handoff page asks renditions for it again, which finds the one made at due time | Claude · reversible | 2026-11-30 | The pair of asset and surface already identifies it (renditions D2); a column would be a second copy of that fact, and a carousel has several | implemented (unit 1) |
| Q12 | When is a Status due, for "Not posted"? | At the post's `scheduledAt` (the time picked, or the minute "now" was pressed); Ready 24 hours after that reads Not posted | Claude · reversible | 2026-11-30 | It is the time the shop chose and the email named; the moment the job ran differs only by queue delay | implemented (unit 1) |
| Q13 | Two posts due at the same minute: one email or two? | One per post for now: each post's due job emits its own `post-due` event (key `post-due:<destination>`), sent at once. ux.md Journey 2's single email naming each, and Q4's "one event naming every handoff due", wait for the hub to group at-once alerts; the handoff page still steps through every Ready Status (unit 2) | Claude · reversible | 2026-11-30 | Each post's job runs alone, and the hub sends at once (Q9): grouping needs a short hold that delays the first, which is the late alert this kit exists to avoid | implemented (unit 1) |

## Parked (Later)
None.

## Merged ids
Absorbed in the 2026-11-21 audit; read the id on the right.
Q1 → parent Q18 · Q3 → Q2 · Q5 → Q4 · Q6 → Q2 · Q8 → Q4
