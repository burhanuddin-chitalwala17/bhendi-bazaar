# bulk-publish unit 2 — suggestions, review, run

- **Status:** done
- **Commit:** `bulk-publish unit 2: runs, page suggestions, send` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q6 added, implemented (run version, `productSeenAt`, barcode-only suggestions, set-aside rules). Q1–Q3 stay decided: their screens are unit 3.

## What changed
- Migration `20261204150000_bulk_runs`: `BulkRun` (state, `reviewedVersion`, `sentAt`), `BulkRunItem` (ticked, action, reviewed `listingVersion` + `fields`, `productSeenAt`, page `createMode`/`targetExternalId`/`pageTitle`/`pageChosen`, `outcome`, `reason`).
- `server/channels/bulk-run.service.ts` (public): `start`, `current`, `get`, `change` (tick by ids or by action, a page, `accept_all`, at the run's version), `send`, and the two job bodies `suggest`, `advance`. `bulk-run.repository.ts` is the one writer; `bulk-run.job.ts` holds `channels.bulk-suggest` and `channels.bulk-send` (handlers in `channels.jobs.ts`, 25 products a batch, each batch queues the next).
- A run's new listings are `marketplacePlan(...).readyIds` (exported from `bulk-publish.service.ts`); its changes are `listingPublishService.review` rows already there. Send claims the run once, then each batch drafts through `listingCreateService.startDraft`/`startFamily` and claims through `listingPublishService.publishProducts` (new) and `publish` (changes, at the reviewed version and fields). No second send path (Q3).
- Pure: `pageSuggestion`, `sendRefusal` in `bulk-plan.ts`. Types: `BULK_RUN_STATE`, `BULK_RUN_ACTION`, `BULK_OUTCOME`, `BULK_ITEM_REASON`, `BULK_SEND_REFUSAL`, `BulkRunDTO`, `BulkSendResultDTO`.
- Routes under `/api/org/[orgId]/channels/[channel]/bulk` (GET overview+run, POST start; `[runId]` GET/PATCH; `[runId]/send` POST); schema `bulk-publish.schema.ts`; `src/components/channel/bulkPublishApiClient.ts`. Feature registry classified. Contract in `docs/contracts/channels.md`.

## Seams for unit 3
- Page polls `bulkPublishApiClient.run` while `state` is `suggesting` or `sending` (`suggested`, `progress`). Every PATCH and Send names `version`; 409 = "Review again".
- `BULK_SEND_REFUSAL` → ux.md copy: `nothing_ticked` "Tick at least one product.", `nothing_new` "Nothing new to send", `stale` "<stale> changed since you reviewed. Review again." (then POST start again), `changed` → re-read, `pages_not_chosen` → step 2, `not_connected` → Reconnect.
- `createsHere: false` (Flipkart) → step 2 is the Seller Hub line. WhatsApp has no run (POST is 404); its page is the overview only.
- The existing `/channels/[channel]/publish` page is still marketplace-publish's review (see u1 handoff).

## Surprises / known limits
- A run that stops at work (retries spent, disconnect, Channels lapsed) is set aside after 30 minutes untouched (`BULK_RUN_STALLED_MS`), so Start makes a new one.
- A batch interrupted after its claims but before recording outcomes labels those products `already_there`/`changed` on retry; nothing is sent twice (the listing claim holds), only the label is off.
- `startFamily` drafts every member (marketplace-publish D7 as shipped); only ticked ones are sent, the rest stay unsent drafts.
- "Saved since review" reads `Product.updatedAt`; an answer change in value rows alone does not bump it.

## How to verify
`npx vitest run tests/unit/bulk-run-plan.test.ts tests/integration/bulk-run.test.ts` (8 integration), `npm run gate`, `npm run test:integration` (154 files green).
