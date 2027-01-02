# Handoff — Razorpay capture fix (Phase 0 done; Phases 1–2 not started)

- **Done:** 2027-01-02, branch `fix/razorpay-auto-capture` (worktree `bhendi-bazaar-razorpay-capture`, from local `main` at `59ccc72c`; `git fetch origin` failed on access, so main may be behind the remote). No migration, no new package.
- **State:** committed; reviewed three times in fresh contexts (`/bb-review`), last verdict **ready**. `npm run gate` passes.
- **Env quirks:** vitest needs Node 22 (`~/.nvm/versions/node/v22.23.3/bin`), and `prisma generate` needs any `DATABASE_URL` (a placeholder works; nothing connects). A fresh worktree needs `npm ci`.

## Why
Live payment `pay_UFzG3XKOg3kECU` (₹668.72, 2026-12-25, Razorpay order `order_UFzFtT6yxWAUC7`) was **auto-refunded**: the account was on manual capture, no code ever captured, and the browser return wrote `paid` on the checkout signature alone (issued at authorisation, before money is collected). The owner has since switched the dashboard to automatic capture.

## What exists (Phase 0)
Decisions: `docs/specs/payment-confirmation/decisions.md` Q1–Q8; `unmatched-payments/decisions.md` Q3 superseded by Q12.
- **Capture per order** — `razorpay.repository.ts` `createOrder` sends `payment.capture: "automatic"`, `automatic_expiry_period: 12`, `manual_expiry_period: 12` (a late authorisation is refunded at once, not held 5 days). Overrides the dashboard.
- **Paid only when captured** — `payment.service.ts` `confirmPayment`: browser path verifies the signature, then `fetchPayment` (4 s timeout, one retry, 4xx not retried). Captured + matching amount → the usual `decideConfirmation`/`confirmPaid`. Not captured → `awaitingCapture`, writes nothing. Lookup failed → `awaitingCapture` + `lookupFailed`. Webhook and sweep paths unchanged (no lookup).
- **Checkout after success** — `useCheckoutPayment.ts`: rechecks verify up to 3× / 2 s (not after `lookupFailed`), then **always** drops bought lines and opens the order page; never re-enables Pay (double-charge guard).
- **Order page watch** — `src/components/order/payment-watch.tsx` (uses `useRefreshWhile`): re-reads every 5 s while `pending_payment`, max 60.
- **create-order tightened** — owner check (guest order by id, owned order only by owner), expired → 409, second gateway order → 409, `attachGatewayOrder` now conditional (`order.repository.ts`), errors via `toErrorResponse`.
- Docs: `docs/contracts/payments.md`, `docs/INTEGRATIONS.md` (Razorpay), spec links decisions.

## Owner actions outstanding
1. Razorpay dashboard: webhook subscribed to **`payment.captured`** (awaiting-capture confirmation depends on it; else hourly sweep).
2. Check whether order `order_UFzFtT6yxWAUC7` is wrongly `paid` in the production DB (pre-fix code wrote paid at authorisation). If so, it must not ship; the money was refunded.
3. Copy call: expired-order page says "…Nothing was charged." (`src/components/order/order-copy.ts` `expiredBody`) — false in the rare paid-after-release case. Soften now or in Phase 1 (unmatched-payments parked Q9).
4. Open the PR from `fix/razorpay-auto-capture` (owner's job; Claude never opens/merges). Then `handoff/` must not reach main (ADR-0084): delete this file before merging.

## Next (needs owner go-ahead; research done 2027-01-02)
**Phase 1 — safety** (≈ a week, one TRD or small-unit commits):
- Capture late authorisations in code on `payment.authorized` and honour the order if stock can be re-held, else refund at once (payment-confirmation parked Q10; owner leaned "capture and honour").
- Webhook: dedupe by `x-razorpay-event-id`; subscribe to `payment.authorized`, `order.paid`, `refund.processed`, `refund.failed`; Zod-parse the entity (currently cast).
- Stuck money made visible: amount mismatch / superseded gateway order today loop 409 with no refund row and Razorpay disables the webhook after 24 h → record + admin list + alert.
- Refund outcomes: add a processed/failed state from `refund.*` webhooks (a STARTED refund that later fails is invisible).
- Sweep: hourly, oldest 20 → more frequent and fair (in-flight orders starve newer ones); order page message once the watch stops (parked Q9).
- Startup check: live vs test key prefix, webhook secret present.
- RBI refund TAT: **set aside by the owner**; only ensure nothing violates it.

**Phase 2 — decoupling** (needs spec + TRD per CLAUDE.md): payments owns a payment-attempts table and never writes Order/stock; checkout moves the order on a "paid / failed / refund owed" signal; break the payments ↔ checkout import cycle; idempotent checkout (retry reuses the pending order); remove `"razorpay"` literals from UI.

Research summaries (our flow map, industry comparison: Razorpay/Stripe/Shopify/Cashfree/Juspay, OWASP) were in the session, not the repo; key sources: razorpay.com/docs/payments/payments/capture-settings/api/, razorpay.com/docs/webhooks/best-practices/, docs.stripe.com/payments/payment-intents/verifying-status.

## Verify
`npx vitest run tests/unit/payment-capture.test.ts tests/unit/checkout-after-payment.test.ts tests/unit/checkout-abandonment.test.ts tests/unit/payment-confirmation.test.ts` — then `npm run gate`.
