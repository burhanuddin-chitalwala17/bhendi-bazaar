# inbox-whatsapp unit 2 — source sends, templates outside the window, statuses

- **Status:** done
- **Commit:** `inbox-whatsapp unit 2: WhatsApp source, templates, statuses [CONTRACT] [MIGRATION]` (this file's commit)
- **Verified:** 2026-12-04
- **Decisions:** Q13 added, implemented (unit 2). Departures from ux.md are listed in it.

## What changed
- `server/channels/whatsapp/inbox-source.ts`: WhatsApp's `ConversationSource`, registered in `registerBuiltSources`.
  - The window is free for 24 hours, then `template_only`.
  - Replies go as text, a picture with a caption, or up to 3 buttons, with our row id as `biz_opaque_callback_data`.
  - `markRead` works. `typing` does nothing. `fetchMedia` refuses until U3.
  - `actions("DM")` is `send_template`.
- `providers/meta/whatsapp-messages.ts` gains `send`, `chatBody` and `markRead`. `meta-limits.ts` gains the window and button limits.
- `server/inbox/inbox-template.service.ts` (`inboxTemplates.choices` / `.send`):
  - The template goes through `deliverByWhatsApp`. The thread row is `kind: TEMPLATE`, sealed as the buyer reads it, with `templateSendId`.
  - A refusal is a `FAILED` row carrying campaigns' reason. A held send is withdrawn.
  - A buyer with no contact is refused `NOT_OPTED_IN`.
- `messageRepository.applyStatus` also matches `templateSendId`. `retry` refuses a TEMPLATE row.
- `whatsAppTemplateService.forChat` and `ChatTemplateDTO` (campaigns). `audienceService.contactForChat` is read only.
- Route `GET|POST …/inbox/conversations/[id]/actions` (`send_template`, `templateReplySchema`), with a feature-registry line.
- UI: `template-picker.tsx` + `useTemplatePicker` + `replyApiClient.templates/sendTemplate`. The reply box shows **Choose a template** when the state is `template_only`. Refusal words are in `notSentReason`.
- Migration `20261204210000_inbox_whatsapp_template_send`: `Message.templateSendId` plus an index. Additive.
- Contracts: `docs/contracts/inbox.md`, `campaigns.md` and `audience.md`.

## Seams for U3
- The order card's **Send checkout link** can reuse `inboxSendService.send` inside the window. Outside it, "Send the link inside a template" needs a template with a link blank. `forChat` fills only `CUSTOMER_NAME` and `SHOP_NAME` today: extend `known` there.
- Media: implement `fetchMedia` in `whatsapp/inbox-source.ts` (Graph `/{media-id}`, then the URL with the token).

## Surprises
- The status-before-row retry in D2 was not needed: our row id rides on every send. Q13 records this.
- `inbox-send.service.ts` sat at the 25 KB file cap, so the template send lives in its own file.
- There is no Messaging settings page yet (whatsapp-sending U4), so the limit refusal has no **Raise limit**.

## Review (fresh context)
- Fixed: a send HELD at the limit is withdrawn, and its row keeps no `templateSendId`, so no later status can flip it. Try again is hidden on template rows. The reason is compared by constant.
- Accepted, and recorded in Q13: a status that lands in the instant before the thread row is written is lost.

## How to verify
`npx vitest run tests/unit/whatsapp-inbox-source.test.ts tests/integration/inbox-whatsapp-send.test.ts` (A2, A3, A6, Q13), then `npm run gate`.
