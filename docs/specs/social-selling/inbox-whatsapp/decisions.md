# Decisions — social-selling/inbox-whatsapp

- **Verified:** 2026-12-04

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented
> ones
> ([ADR-0062](../../../adr/0062-a-decision-is-replaced-until-it-is-implemented-and-superseded-after.md)).
> Owner decides money, policy, irreversible data, external commitments, taste. Claude decides the
> rest, marked `Claude · reversible`. Ids here are this subfeature's own; "parent Qn" means
> [../decisions.md](../decisions.md). Binding here from the parent: Q2, Q7, Q8, Q12, Q34, Q37, Q63.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | Which WhatsApp events reach the inbox, and what does a thread show? | Inbound messages (`messages`), the shop's own sends from the Business app (`smb_message_echoes`) and statuses for messages sent from the inbox. The shop's messages show Sent, Delivered, Read or Failed; a template is stored rendered with its values, so the thread reads as the person saw it. Group chats never appear: the Cloud API does not deliver them | Claude · reversible | 2026-11-06 | What a two-way chat needs; contacts sync is whatsapp-contacts' | decided |
| Q9 | How is the person shown? | The name WhatsApp gives (profile name), with the number formatted when Meta gives it; otherwise the username, the person being keyed by Meta's business-scoped id (parent Q96). A number is contact data (ADR-0024) | Claude · reversible | 2026-11-21 | Meta may withhold the number. was: the profile name and the number, always | decided |
| Q12 | What does unit 1 add to land WhatsApp's messages? | A new fact `person-rekeyed` (shared `social-events`) from the `user_changed_user_id` system message, which the inbox applies by moving the DM thread to the new key in place; when a thread already holds the new key both are left as they are, readable. A WhatsApp number used as a key is in E.164, as consent-core keys it. A location keeps its point (`coordinates` on the message fact) and its row's sealed body is JSON `{ place, latitude, longitude }`, named by its kind in the list like a cart, so a thread can open it in Maps (R6, ux journey 6). An echo takes its own timestamp, not the delivery's, so crossing replies sort true. Statuses that arrive before their row stay unit 2's (D2) | Claude · reversible | 2026-11-25 | Each keeps what arrived instead of dropping it; a merge of two threads is a person's history rewritten and waits for a case that needs it. Inbox-core's unit 2 reader must decode a `LOCATION` body as JSON. Not done: a number-keyed thread is not joined when the same person later arrives with a scoped id (Meta sends the id on every message since 31 March 2026, so such threads are rare); no WhatsApp thread exists outside test databases yet, so the move to E.164 keys needs no data migration | implemented (unit 1) |
| Q13 | What does unit 2 add to send from a WhatsApp thread? | WhatsApp's source sends free replies inside the 24 hours (text, a picture with caption, up to three reply buttons) with our row id as `biz_opaque_callback_data`; marks read; typing is a no-op (Meta ties it to a named message) and files wait for unit 3. After the window, **Choose a template** lists only approved templates whose every blank a chat can fill (the buyer's name, the shop's), filled and priced; Send calls `deliverByWhatsApp` (UTILITY or MARKETING by the template's category) and the thread keeps a `TEMPLATE` row, sealed as the buyer reads it, linked by `templateSendId`, so Meta's statuses reach it. A refusal is a failed row with campaigns' reason, never retried as words; a send held at the limit is withdrawn at campaigns, so a later release never sends what the thread shows refused. A buyer with no contact is refused as not agreed, and no contact is made. A status matching no row is not retried: the callback id names our row from the moment it is written | Claude · reversible | 2026-12-04 | Our id on every send means a status never precedes its row, so D2's retry has nothing to wait for. Departures from ux.md: the limit line has no amount and no **Raise limit** (the Messaging page is whatsapp-sending U4's), "no payment method" has no reason in campaigns yet, and the preview is the template's English text even when campaigns picks the buyer's Hindi one. Not done: a template campaigns' job fails without a status stays Sending; a template's status arriving in the instant between campaigns' answer and the thread row's write is lost | implemented (unit 2) |

## Parked (Later)
None.

## Merged ids
Absorbed in the 2026-11-21 audit; read the id on the right.
Q2 → parent Q12 · Q3 → parent Q37 · Q4 → parent Q8 · Q5 → parent Q8 · Q6 → Q1 · Q7 → parent Q12 · Q8 → Q1 · Q10 → Q1 · Q11 → parent Q8
