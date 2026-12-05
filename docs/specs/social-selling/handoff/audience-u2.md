# audience unit 2 — checkout box and store button

- **Status:** done
- **Commit:** `audience unit 2: checkout box and store button [CONTRACT] [MIGRATION]` (this commit)
- **Verified:** 2026-12-03

## What changed
- Migration `20261203090000_order_offers_consent`: `Order.offersConsent`, `Order.offersConsentVersion`.
- Checkout: `createOrderWithShipmentsSchema.offersConsent` (a tick, never a version); `server/checkout/offers-consent.ts`
  (`CHECKOUT_CONSENT_VERSION`, `offersConsentColumns`, `checkoutOptInOf`); `payment-confirmed.ts` enqueues the shared
  `audience.checkout-opt-in` (`server/shared/jobs/checkout-opt-in.job.ts`) for a ticked order.
- Audience: `checkout-opt-in.service.ts` (each shop + PLATFORM, WhatsApp and email, source CHECKOUT_BOX, evidence
  `{orderId, version}`; a STOP since `tickedAt` stands); `contactRepository.forOrder`; `consentRepository.stoppedSince`;
  `audienceService.storeButton`/`storeButtonText`; a YES with the shop code is source STORE_BUTTON (contact too).
- Channels: `whatsapp-store-number.service.ts` (connected number's wa.me digits, from `healthJson.displayNumber`).
- UI: `Checkbox` above Pay (`CHECKOUT_COPY.offersConsent`), unticked; "Get offers on WhatsApp" in `StorefrontHero`
  and `ThemedFooter` via `src/data-access-layer/store-offers.dal.ts`; `src/lib/wa-me.ts` (support link uses it).
- Registry: `audience.checkout-opt-in` classified core. Decisions: Q8, Q10 implemented; new Q25–Q28.

## Seams the next units build on
- U1's Grow card switch ("Add Get offers on WhatsApp to your shop page") should gate `audienceService.storeButton` (Q26).
- Contact `source` ORDER / STORE_BUTTON and consent source CHECKOUT_BOX / STORE_BUTTON for the Audience page.

## Surprises
- Review: Q22–Q24 were retired ids (renumbered to Q25–Q28); a STOP sent while paying must beat the tick, so the
  cutoff is the order's creation, not `paidAt`. A failed enqueue is only logged; a sweep is parked in Q27. Closed: the hourly opt-in sweep, Q38.
- `order.service.ts` sits at the 25 KB cap; a stale "Flow" comment was cut to make room.
- Tests were written alongside the code rather than strictly first; each guard was mutation-tested.

## How to verify
`npx vitest run tests/integration/audience-checkout-opt-in.test.ts tests/integration/consent-keywords-sync.test.ts tests/unit/checkout-offers-consent.test.ts`
