# whatsapp-campaigns unit 2 — run, stop, resume, late

- **Status:** done
- **Commit:** `whatsapp-campaigns unit 2: run, stop, resume, late …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q3 and Q13 → implemented (unit 2). Added Q21 (how the run departs from D4/D6: no products attached
  yet, no `campaign` lane, holds keep their place, "there" for a nameless customer, lateness found by the run itself).

## What changed
- `campaign-run.service.ts` (new): `run(payload, now)` → `gone | late | not-sending | stopped | done`. A SCHEDULED one
  more than 6 h past its minute turns LATE; otherwise SCHEDULED → SENDING (`startedById` = scheduler). Unanswered claims
  first, then batches of 20 claimed under the campaign's row lock, each sent through `deliverByWhatsApp` (key
  `campaign:<id>:<contactId>`, `sourceRef` `campaign:<id>`), then DONE with leftovers NOT_SENT `CONFIRMED_REACHED`.
- `campaign.repository.ts`: `start`, `markLate`, `resumeLate`, `end` (stop/cancel + PENDING → NOT_SENT), `claimBatch`,
  `answer`, `unanswered`, `finish`. A recipient SENT with no `sendId` is a claim not yet answered.
- `campaign.service.ts`: `stop`, `cancel` (DRAFT, SCHEDULED, LATE), `sendLate` (LATE → SENDING, a new run job).
- `campaign.types.ts`: `NOT_SENT_REASON`, `RECIPIENT_FAIL_REASON`, `LATE_AFTER_MS`, new copy.
- `whatsAppSendService.earlier(orgId, key)`; `audienceService.namesOf(orgId, ids)`.
- Routes `POST …/campaigns/[id]/stop|cancel|resume` (no body), registered in `feature-registry.ts`; client calls added.
- `campaigns.jobs.ts`: the run job's handler is real now.

## Seams for unit 3 (report, UI)
- Report counts: `CampaignRecipient` grouped by `(state, reason)`; delivery status and actual cost from `WhatsAppSend`
  rows with `sourceRef = campaign:<id>` (joined by `sendId`). A hold is SKIPPED with reason `LIMIT`/`LIMIT_NOT_SET`.
- Progress "Sending · 64 of 104" = SENT recipients of `confirmedCount`. "Stopped by …" = `stoppedById` (also set by cancel).
- Late's Send now → `campaignsApiClient.resume`; Cancel → `.cancel`; Stop sending → `.stop`. All answer `{ campaign }`, 409 otherwise.
- No GET routes yet: pages read `campaignService` on the server.

## Surprises
- Products are not sent (Q21a): whatsapp-sending's templates have no catalogue button and the port no product
  section. `productIds` are kept; a follow-up in whatsapp-sending is needed for R1's products.
- A stop lets the batch already claimed (≤ 20) go; the test proves 20 of 45 sent, 25 NOT_SENT.

## How to verify
`npx vitest run tests/integration/whatsapp-campaigns-run.test.ts` (9) and `…/whatsapp-campaigns.test.ts` (8), then
`npm run gate`. Full `npm run test:integration`: 161 files passed.
