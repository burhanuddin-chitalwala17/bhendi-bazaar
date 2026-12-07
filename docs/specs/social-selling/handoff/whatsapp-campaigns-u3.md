# whatsapp-campaigns unit 3 — report and UI

- **Status:** done
- **Commit:** `whatsapp-campaigns unit 3: report and UI …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q14 → implemented (unit 3). Added Q22 (button taps and "See who" parked, products a note, route
  `/customers/campaigns`, editor a full page, refresh instead of `useChangeFeed`, IST minute, no plan gate on the
  report, a released hold counts as sent). This is the TRD's last unit.

## What changed
- `campaign-report.service.ts` (new): `of(campaign)` → `CampaignReportDTO` from recipients grouped by (state, reason)
  and the sends of `campaign:<id>` grouped by (state, failReason); a hold Send held released counts as sent.
  `campaignService.report(orgId, id)`. Repos: `campaignRepository.recipientCounts`, `heldSends`;
  `whatsAppSendRepository.statusesOf`, `released`.
- `campaign.types.ts`: `CampaignReportDTO`, `ReasonedCount`, `CAMPAIGN_CHIP`, `CHIP_STATES`.
- Pages under `src/app/(org)/org/[orgId]/customers/campaigns/`: the tab (chips Drafts · Scheduled · Sent), `new`,
  `[id]/edit` (both through `campaign-editor-page.tsx`), `[id]` (the report; a draft redirects to edit).
- `src/components/campaigns/`: editor, review sheet, report figures, actions (stop, cancel, send now, duplicate),
  table, hooks, `campaigns-copy.ts`, `campaign-view.ts` (preview, IST minute). `CustomersTabs` gains Campaigns.
- `campaigns.dal.ts`; `ROUTES.org.customerCampaigns|newCampaign|campaign|editCampaign`.
- `docs/contracts/campaigns.md` (the report), `server/campaigns/CLAUDE.md`, file-cohesion RECORDED for the DAL.

## Seams
- Button taps: when the port carries quick-reply payloads (audience Q33), add a figure from inbound button facts
  carrying `campaign:<id>`.
- Products: the editor's Products section is a note until whatsapp-sending carries catalogue sends (Q21a).
- "See who" per figure: a page of recipients filtered by (state, reason) on `campaignRepository`.

## Surprises
- `HandoffSheet`'s trigger opens the sheet; the editor ignores that open so the sheet opens only after the save.
- portal-hints reads `help="…"` from each page file, so new/edit pass `help="customers"` to the shared page.

## How to verify
`npx vitest run tests/integration/whatsapp-campaigns-report.test.ts` (4), `tests/unit/campaigns-ui.test.ts` (3),
`npm run gate`. Full `npm run test:integration`: 164 files passed. On a phone: Customers → Campaigns → New campaign.
