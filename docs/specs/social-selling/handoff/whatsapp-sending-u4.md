# whatsapp-sending unit 4 — Messaging page, limit sheet, templates UI

- **Status:** done
- **Commit:** `whatsapp-sending unit 4: Messaging page …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q13 and Q21 implemented; Q29 (copy-as-new for Edit and resubmit / Restore), Q30 (library-image header parked, supersedes that clause of Q5), Q31 (small ux.md departures) added.

## What changed
- `messaging-page.service.ts`: `page(orgId)` — settings, month spend, spend state (first use / no limit / ok / near 80% / at limit), marketing messages left, held sends priced by purpose, connection and quality, approved template count. Pure `spendStateOf`, `marketingLeftOf`.
- Settings saves are a compare-and-set on `version` (Q21): `messagingSettingsRepository.apply(…, expected)`; stale → `ConflictError` 409. Version 0 with no row creates it; a racing second first-save is refused.
- `channels/whatsapp-ready.service.ts`: `whatsAppStanding(orgId)` (connected + Meta's quality).
- `whatsAppSendRepository.heldByPurpose`.
- Routes under `/api/org/[orgId]/messaging/`: `PUT limit|hours|advanced` (core), `POST send-held`, `POST templates` (Social selling), `DELETE templates/[id]` (core). Schemas in `src/lib/validation/schemas/messaging.schema.ts`; the template schema runs `refusalOf`, so the editor refuses what the server does. Limit capped at ₹99,99,999.
- Pages: `shop/details/messaging` (+ loading), `…/messaging/templates`, `…/messaging/templates/new?from=<id>`. Components in `src/components/campaigns/` (`messaging-settings`, `limit-sheet`, `hours-card`, `advanced-fold`, `template-list`, `template-editor`, hooks, `messagingApiClient`, `messaging-copy`, pure `messaging-view`).
- Links: Shop details → Messaging; WhatsApp card and Social home's Spending limit step → `messaging?limit=1` (opens the sheet, spec A1), Templates step → templates list; Order updates' Raise limit → the sheet.

## Seams for the next units
- `ROUTES.org.messaging(orgId, { limit: true })`, `messageTemplates`, `newMessageTemplate(orgId, from?)`.
- The "Messages paused … N held" notice is still the hub's to send on `tellShop` (Q18); the page shows the at-limit state.
- `whatsapp-card.ts` still passes `templatesApproved: false`; `messagingPageService.page().approvedTemplates` can feed it.

## Surprises
- `Checkbox` takes its own `label`; raw radios fail the primitives test, so the category picker is two pressed buttons.
- One guard (`expected !== 0`) survived mutation until a "version the shop never had" test was added.

## How to verify
`npx vitest run tests/unit/messaging-view.test.ts tests/integration/messaging-page.test.ts`, then `npm run gate`. Full `npm run test:integration` green (162 files). On a phone: Shop details → Messaging → Set limit → chip → Save; Message templates → Copy and edit → Submit.
