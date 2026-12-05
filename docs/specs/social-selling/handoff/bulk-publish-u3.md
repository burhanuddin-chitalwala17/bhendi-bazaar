# bulk-publish unit 3 — the bulk page

- **Status:** done
- **Commit:** `bulk-publish unit 3: the bulk page` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q1, Q2 implemented (unit 3). Q7 added, implemented (route, fix links, entry points, rows at every width, retry shown as progress). Q3 stays **decided**: the Products page's "Put on a channel" entry is parked (needs a channel picker the TRD does not cover).

## What changed
- Page `src/app/(org)/org/[orgId]/channels/[channel]/bulk/` (`ROUTES.org.channelBulk`), read through `src/data-access-layer/bulk-publish.dal.ts` (overview + current run; 404 when never connected or not a listing source). `/publish` stays marketplace-publish's review.
- `src/components/channel/`: `bulk-publish.tsx` (bar, stepper, ActionBar Send / Sending, done panel, reconnect state), `bulk-fix-step.tsx` (step 1), `bulk-review.tsx` (step 2 pages, step 3 review, 50 a group), `bulk-steps.ts` (pure: opening step, fix links, Send's answers), `useBulkRun.ts` (start/change/send at the read version, polls every 3 s while suggesting or sending, 409 → re-read), `useMovedToReady.ts` (Partial toast via sessionStorage), `bulk-publish-copy.ts`.
- Entry points: "Publish many" on a connected Amazon/Flipkart card; "Fix what's left out" on the WhatsApp card.
- `ROUTES.org.fixProductsFor(orgId, channel, fact)` for readiness-fix's page. The Flipkart Seller Hub line lives in `platform-listing-copy.ts` (`NO_NEW_HERE`), the vocabulary test's allowed file.

## Seams / what's left
- Feature close (`npm run spec:status -- bulk-publish Implemented`) not run: Q3's Products-page entry is parked; whoever builds it closes the feature.
- A run is started automatically when Pages or Review opens with none at work (and the channel is connected); a DONE run keeps its panel until "Review again".

## Surprises
- `isActive`'s type guard narrows a `run` it rejects to `null`, so `run?.state` checks have to come before it in one expression.

## How to verify
`npx vitest run tests/unit/bulk-publish-page.test.tsx` (13), `npm run gate`, `npm run test:integration` (156 files green). On a phone: Channels → Amazon card → Publish many.
