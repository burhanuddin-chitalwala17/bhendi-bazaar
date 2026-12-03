# whatsapp-sending unit 3 — templates and starters

- **Status:** done
- **Commit:** `whatsapp-sending unit 3: templates and starters …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q5 replaced and implemented (three buttons, text header for now); Q26–Q28 added (implemented). Q3 stays decided (Hindi waits for its reader); Q7 stays decided (status and archive ship here; the campaign hold is whatsapp-campaigns').

## What changed
- Migration `20261204120000_whatsapp_templates`: `WhatsAppTemplate` (unique shop, name, language; CHECK on status, language, category). A new table only.
- `providers/meta/whatsapp-templates.ts` + `whatsAppPort.createTemplate | listTemplates | deleteTemplate` on the number's business account (`externalBusinessId`). `listTemplates` says whether the list is complete. `whatsAppPort.use` now takes a partial fake; a missing method throws.
- `campaigns/templates.ts` (pure): the editor's refusals (1,024 chars, ≤3 blanks from `TEMPLATE_BLANK`, none at the edges, ≤3 buttons, header ≤60), Meta's shape with named params + examples (Q22), the STOP footer on marketing, Meta's words in ours, the starter set (7 × EN; Hindi drafted, held by `HINDI_REVIEWED_ON`, Q26).
- `whatsapp-template.service.ts`: `list`, `create` (audited), `archive` (audited, deleted at Meta), `reconcile` (the `campaigns.submit-starters` handler and daily look, Q28), `statuses` (the `template-status` sink), `approvedFor`.
- `deliverByWhatsApp` resolves the approved template: buyer's language, else the caller's, else EN (R7); priced at its category (Q14); none → SKIPPED `NO_TEMPLATE` (Q27), which the hub plug falls to email. `rates.categoryOf` is gone.
- Channels' `maintain` queues `campaigns.submit-starters` daily per Connected number: the connect-whatsapp Q31 backfill.

## Seams for the next units
- **U4 (Messaging page, templates UI):** `whatsAppTemplateService.list/create/archive`; no route, Zod schema or rate-limit entry exists yet — add `NewTemplateInput`'s schema in `src/lib/validation/schemas/`. "Edit and resubmit", Restore and a library-image header are U4's. First-use progress: count rows SUBMITTING/IN_REVIEW among `starterKey` rows.
- **order-updates, hub-marketing, campaigns:** send by a template *name* the shop has approved (starters are `bb_<key>`, e.g. `bb_order_update`). A name with no approved row is skipped `NO_TEMPLATE`.
- **Owner:** read the English starters in `server/campaigns/templates.ts`; have the Hindi read, then set `HINDI_REVIEWED_ON`.

## Surprises
- A4 says twelve starters; R5 lists seven purposes, so 14 with Hindi, 7 until it is read (Q26).
- Tests that sent through the port with no template now seed one (`tests/helpers/whatsapp-templates.ts`).
- Two guards survived mutation because the unique index backstops them (the in-memory "already have it" skip and the stuck-row reclaim); idempotency rests on the index.

## How to verify
`npx vitest run tests/integration/whatsapp-templates.test.ts` (14), the three updated send tests, then `npm run gate`. Full `npm run test:integration` was green (152 files).
