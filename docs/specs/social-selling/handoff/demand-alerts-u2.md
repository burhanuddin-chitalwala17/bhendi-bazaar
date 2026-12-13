# demand-alerts unit 2 — re-check, guards, hours; switches

- **Status:** done (with UI left for a follow-up: Q16)
- **Commit:** `demand-alerts unit 2: switches, re-check, hours [CONTRACT] [MIGRATION]` (this commit)
- **Feature path:** `notification-hub/demand-alerts`. Last unit in the TRD's Delivery list; Q16 names what is still owed.
- **Decisions:** Q8, Q12 implemented; Q15, Q18 added and implemented; Q16, Q17 added (decided). Q7 stays decided: the
  shop is not yet "told once" at the spending cap (WhatsApp → email already works through hub-marketing).

## What changed
- Migration `20261204230000_demand_alert_guards`: `MessagingSettings.alerts` (JSON switches) and `AlertGuard`.
- campaigns: `BUYER_ALERT`, `AlertSwitches`, `AlertRowDTO`; `messagingSettingsService.setAlert` (one atomic jsonb merge),
  `nextOpening` (pure, `messaging-rules.ts`, exposed on the service).
- notifications: `demand-alert-messages.ts` — the five renders, each re-reading its fact at send and answering
  `{ skip }` (`PRICE_ROSE_BACK`, `SOLD_OUT`, `ORDERED`, `AUCTION_CLOSED`); registered in `marketing-messages.ts`.
  `MarketingRender` may now answer `{ skip }`; both plugs honour it.
- `demand-alerts.service.ts`: the switch gate replaces Q13's no-words gate (`ALERT_SWITCH`); `fanOutPage` re-checks the
  switch, defers outside hours (ending-soon dropped), takes an `AlertGuard` per price drop (`alert-guard.repository.ts`),
  and its first back-in-stock page tells askers in chat (`tellAskers`). `rows`/`setSwitch` feed the card.
- Route `PUT /api/org/[orgId]/notifications/alerts` (owner only); `AlertsToBuyersCard` + `useAlertSwitches` on the
  Notifications page. Facts: `productService.alertFacts` gains name, slug; `cartService.leftFacts` gains `unitsByOrg`;
  `biddingService.alertFacts` gains slug.

## Seams for the follow-up (Q16)
- Estimate, orders, Not connected / No one opted in / At limit lines and the activity sheet build on
  `demandAlertsService.rows` and `Delivery.reason` (the new skip reasons).
- Templates `bb_alert_*` (`ALERT_TEMPLATE`) must be submitted and approved; until then alerts go by email (Q17).

## Surprises
- Renders load fact services lazily: catalog, cart and bidding reach the hub, so a static import is a load-order cycle.
- Review (fresh context) fixed: askers were told outside hours and keyed by UTC day; they now ride the first fan-out
  page with an IST day. Accepted: a guard taken for an alert later skipped still counts that day (Q15).

## Mutations (each turned demand-alerts.test.ts red)
switch gate → `alerts`; guard take → `false`; ending-soon drop removed; price-rose-back re-check removed.

- After the rebase, one gate run failed a unit test once (`expected 499 to be 500`) and passed on rerun: a flake, not this unit.

## How to verify
`npx vitest run tests/integration/demand-alerts.test.ts tests/unit/next-opening.test.ts` (11 + 4), `npm run gate`.
On the preview as a shop owner: Shop details → Notifications → "Alerts to buyers", toggle a row, see the toast.
