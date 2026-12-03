# whatsapp-campaigns unit 1 — model, review, confirm

- **Status:** done
- **Commit:** `whatsapp-campaigns unit 1: model, review, confirm …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q1 stays decided (its run is unit 2). Added Q5 (how the review finds skip reasons, who the snapshot holds; implemented).

## What changed
- Migration `20261204220000_campaigns`: `Campaign` (CHECK on state, ≤30 products, SCHEDULED needs `scheduledAt`) and
  `CampaignRecipient` (PK campaign+contact, cascades with campaign and contact). New tables only.
- `campaign.types.ts`, `campaign.repository.ts` (one writer of both), `campaign.service.ts` (`list`, `get`, `create`,
  `edit`, `review`, `confirm`), `campaign-review.service.ts` (`evaluate`), `campaign-run.job.ts` (`campaigns.run` spec;
  its handler in `campaigns.jobs.ts` throws until unit 2, so a run is retried, never dropped).
- `src/components/campaigns/campaignsApiClient.ts`: `create`, `edit`, `review`, `send`, `schedule` for U3.
- audience: `contactListService.listReach(orgId, listId)` → `{ mayReceive, notOptedIn, stopped }` (Q5).
- `marketingTouchRepository.atRule` — the how-often preview as one grouped count, no lock.
- Routes (Social selling): `POST /api/org/[orgId]/campaigns`, `PATCH …/[id]`, `POST …/[id]/review|send|schedule`;
  schemas in `campaign.schema.ts`. No GET routes: U3's pages read `campaignService` on the server.

## Seams for the next units
- **U2 (run):** replace the throwing `campaignRunJob` handler in `campaigns.jobs.ts`. Payload `{ orgId, campaignId, version }`; end if the
  row's version moved (edit bumps it and deletes the snapshot). The snapshot holds everyone who may receive,
  **including those at the how-often rule at review**; `confirmedCount` is who will get it. Stop sending once
  `confirmedCount` recipients are SENT (Q3). Blanks `customer_name`/`shop_name` are filled at send; the rest are in
  `values` (lower-case keys). Send state SENDING sets `startedById` at confirm; a scheduled run sets it when it starts.
  Cancel/stop, LATE sweep and the `(orgId, state, scheduledAt)` index use are U2's.
- **U3 (UI):** review DTO has every number ux.md's sheet shows (`overLimitPaise`, `wouldHold`, `connected`,
  `month.limitSet`). Send/schedule bodies take `{ version, count }` — count is the number on the button; a 409 means
  review again.

## Surprises
- `ChannelConnection` needs `externalAccountId` + a token to pass its CHECK in fixtures.
- Reading pg-boss `start_after` through `$queryRawUnsafe` returns a Date shifted by the local offset; the test compares
  epoch milliseconds.
- No product-in-catalogue check yet: drafts only refuse another shop's product (catalogue membership is D6, U2).

## How to verify
`npx vitest run tests/integration/whatsapp-campaigns.test.ts` (8), then `npm run gate`. Seven guards mutation-tested
(see the commit body).
