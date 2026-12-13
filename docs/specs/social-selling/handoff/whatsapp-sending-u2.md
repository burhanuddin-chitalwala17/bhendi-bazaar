# whatsapp-sending unit 2 — send job, statuses, settlement

- **Status:** done
- **Commit:** `whatsapp-sending unit 2: send job, statuses, settlement …` on `meta-whatsapp-connector` (this file ships with it)
- **Built by:** the session that re-claimed the seven units abandoned at the usage limit on 2026-12-01.
- **Decisions:** Q20 implemented; Q22–Q25 added (named blanks, actual price from Meta's category, a lost answer settled at its estimate after 48 h, recipient and retries).

## What changed
- `server/channels/whatsapp-port.service.ts` + `providers/meta/whatsapp-messages.ts`: `whatsAppPort.sendTemplate(orgId, message)`.
  - Sends from the shop's connected number under its `messages` lease, with our row id as `biz_opaque_callback_data`.
  - Answers a `SendOutcome` the way `conversationSources.send` does. `whatsAppPort.use(fake)` is the test seam.
  - Only campaigns may import it: `tests/unit/module-boundaries.test.ts`.
- `server/campaigns/whatsapp-delivery.service.ts`: `run(orgId, sendId)` for the `campaigns.wa-send` job (`wa-send.job.ts`, registered in `campaigns.jobs.ts`, imported by `worker/main.ts`).
  - The job claims QUEUED → CLAIMED, then calls Meta.
  - On the answer: sent → SENT; busy → QUEUED again in 5 s (no attempt counted); slow-down or unavailable → QUEUED with an attempt counted, then FAILED LIMIT on the 5th.
  - Any other refusal → FAILED with a reason. A lost answer → UNCERTAIN, never re-sent, and settled at its estimate 48 h later if no status comes (Q24).
- `whatsAppDelivery.statuses`: the `campaigns.message-status` sink, ordered after the inbox's.
  - It matches `callbackRef` to a row of the shop that owns the connection, and moves the state forward only.
  - The first delivered or read status settles spend (Q23). A failed status settles at 0.
- `deliverByWhatsApp` and `sendHeld` enqueue the job in the transaction that queues the row.
- `audienceService.whatsAppAddress(orgId, contactId)`: the number, else the WhatsApp id.
- Migration `20261202060000_whatsapp_send_job` adds `platformMessageId`, `attempts`, `failReason`, `sentAt` and `settledAt`. It only adds columns.
- `feature-registry.ts`: `campaigns.wa-send` is core. It sends what the port already admitted, and settlement must run whatever the plan.

## Seams for the next units
- **whatsapp-sending U3 (templates):**
  - The port still takes the template by name and language.
  - Resolve the shop's approved template there, and create templates whose body parameters are named after the lower-cased value keys (Q22).
  - `campaigns.submit-starters` still has no handler (connect-whatsapp Q31).
- **inbox-whatsapp U2:** template sends from the inbox go through `deliverByWhatsApp`, never the port.
- **order-updates U2, hub-marketing U1:** call `deliverByWhatsApp` with UTILITY or MARKETING. Rows show their outcome through `failReason`.

## Surprises
- `values` is `jsonb`, and Postgres reorders its keys. Named parameters make that harmless (Q22); positional ones would not.
- A contact with neither a number nor a WhatsApp id is skipped by `may` as NO_CHANNEL before it is ever queued. NO_NUMBER is only for one whose number went afterwards.

## How to verify
`env -u MIGRATE_DATABASE_URL -u CREDENTIAL_KEYS DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/whatsapp-send-job.test.ts tests/integration/whatsapp-sending.test.ts tests/unit/whatsapp-send-pricing.test.ts tests/unit/module-boundaries.test.ts`, then `npm run gate`.
