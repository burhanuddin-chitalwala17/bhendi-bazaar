# Handoff — listing-drafts U3 (done)

- **Written:** 2026-12-14, by the U3 build session
- **Branch:** `ai-listing-build` (chain A)
- **TRD:** [D3](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 3. No behaviour; no A id closed.

## What U3 did
U2 had already narrowed the whole tree (decisions Q26). U3 checked each of those choices outside catalog against D3:
- checkout and cart
- promotions
- bidding
- channels
- listing
- wishlist
- payouts
- analytics
- content
- `src/data-access-layer/` and `src/domain/product.ts`

**None of Q26's choices changed.** One class of read was missed, and decisions Q27 logs it.

The missed class is a template literal. It accepts `null`, so `tsc` never flagged these reads, and a draft would print "null":
- `server/analytics/dashboard.repository.ts`: the recent reviews title ("New review for …"). It now uses `mustBeOnSale`, and the select gains `id` so the error names the product.
- `server/channels/channel-family.service.ts`: the family save's three `ConflictError` messages. They now use `mustBeOnSale`.

These stay as they are, because each falls back to another real value rather than to `""` or `0`:
- `channel-stock.service.ts`: `product?.name ?? title ?? sku`
- `channel-settle.service.ts`: `?? "another product"`
- `promotion.repository.ts`: an offer target's `?? null`

The `src/` template sites read `@/domain/product` DTOs, where `name` is a `string`.

## Files changed
- `server/analytics/dashboard.repository.ts`
- `server/channels/channel-family.service.ts`
- `tests/integration/product-drafts-release-n.test.ts`: one test added, "the dashboard never titles a review on a draft…"
- `docs/specs/ai-listing/listing-drafts/decisions.md`: Q27

## Mutation recorded
The dashboard's `mustBeOnSale` was removed, which turned `product-drafts-release-n` red; the line was then restored.

## Seams for U4
Unchanged from [listing-drafts-u2.md](listing-drafts-u2.md).

One thing for U4's census: `review.service.ts` refuses a review through `productsRepository.isOnSale`. That must spread `ON_SALE` once `AVAILABLE` is renamed, because it is what keeps a draft from ever having a review.

## Surprises
- The container's Postgres was down at session start, so it was started with `service postgresql start`.
- `bhendi_bazaar_ci` was missing U2's migration. `prisma migrate deploy` applied it to that disposable database.
- The Prisma client was stale. It needed `npx prisma generate` before the integration tests would run.

## Verify
- `npm run gate`: typecheck, unit tests and boundary lint all PASS.
- `npm run test:integration` with `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci`: 102 files and 774 tests pass.
