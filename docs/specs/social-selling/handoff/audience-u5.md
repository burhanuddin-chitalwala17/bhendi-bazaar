# audience unit 5: First offer and Grow card

- **Status:** done
- **Commit:** `audience unit 5: first offer and Grow card [CONTRACT] [MIGRATION]` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q20, Q23, Q33 implemented. Added Q34 (how a first offer goes out, who gets one, the counts) and Q35
  (what building left out or added). Parked: the store button's switch, the product from the last post, a Shop now link.

## What changed
- **Campaigns' port [CONTRACT]:** `SEND_PURPOSE.FIRST_OFFER` skips `may`; after the template and how-often it takes
  `audienceService.claimFirstOffer` in the send's own transaction (skip `ALREADY_OFFERED`, or `STOPPED`), then spend and
  a touch as marketing. Send held asks `holdsFirstOffer` instead, and gives the claim back (`unclaimFirstOffer`) when
  the release skips it. `DeliverByWhatsAppInput.quickReplies` lands on `WhatsAppSend.quickReplies` and goes to Meta as
  `button`/`quick_reply` components by index (`templateBody`). `FIRST_OFFER_TEMPLATE = "bb_first_offer"`.
- **Migration `20261205000000_first_offer_runs`:** `FirstOfferRun` (one RUNNING per shop, partial unique index; CHECKs on
  state and counts), `WhatsAppSend.quickReplies TEXT[]` default empty, the send's purpose CHECK widened. Nothing dropped.
- **Audience:** `first-offer.service.ts` (`view`, `start`, `run`), `first-offer-run.repository.ts` (`reserveSlot`: 100 an
  IST day and never past `total` in one statement), job `audience.first-offer` (retried; re-enqueues for 10:00 IST).
  `claimFirstOffer` now also asks not removed from the phone and reachable.
- **Route** `POST /api/org/[orgId]/audience/first-offer` (`audience-first-offer.schema.ts`), Social selling.
- **UI:** `GrowCard` (Hide per device), `FirstOfferSheet` (product, preview, cost, month, pace, Send), copy in
  `audience-copy.ts` (`GROW_COPY`, `FIRST_OFFER_UI_COPY`); the Customers page reads `firstOffer` through the DAL.

## Seams
- `firstOfferService.view(orgId)` → `FirstOfferDTO`; a run's figures are the claims since it started (runs never overlap).
- Any other sender may use `SEND_PURPOSE.FIRST_OFFER` + `quickReplies`; the port is the once-ever authority.

## Surprises
- Review: a held first offer skipped at release would have spent the contact's one offer; a run waiting on a lost
  connection would have blocked Send forever; how-often skips ended the run instead of waiting. All fixed and tested.
- Partial unique indexes name no column, so `start` maps any P2002 on its create to "already going out".

## How to verify
`npx vitest run tests/integration/audience-first-offer.test.ts tests/unit/consent-first-offer.test.ts
tests/unit/whatsapp-send-pricing.test.ts`; `npm run gate`; full `npm run test:integration`. On a phone: Customers →
Grow your list → Send first offer → product, preview, "<n> × about ₹0.87", Send → the line shows progress.
